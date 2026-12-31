(function() {
    // ===== 关于启动器内嵌模式辅助 =====
    // 系统设置页已内嵌至关于启动器弹窗：所有 DOM 查询优先限定在 #accountSettingsRoot 内，
    // 动态弹窗挂载到 #asPortalRoot（body 直属层），避免与 index.html 自身元素/样式冲突。
    function isAsEmbedded() {
        return !!asRootEl();
    }
    function asRootEl() {
        return document.getElementById('accountSettingsRoot');
    }
    function asPortalEl() {
        return document.getElementById('asPortalRoot');
    }
    function asEscapeId(id) {
        if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(id);
        return String(id).replace(/([ #.;?+*~':"!^$[\]()=>|/@])/g, '\\$1');
    }
    function asQuery(sel) {
        var root = asRootEl();
        if (!root) return document.querySelector(sel);
        var el = root.querySelector(sel);
        if (el) return el;
        var portal = asPortalEl();
        return portal ? portal.querySelector(sel) : null;
    }
    function asQueryAll(sel) {
        var root = asRootEl();
        if (!root) return Array.prototype.slice.call(document.querySelectorAll(sel));
        var list = Array.prototype.slice.call(root.querySelectorAll(sel));
        var portal = asPortalEl();
        if (portal) {
            list = list.concat(Array.prototype.slice.call(portal.querySelectorAll(sel)));
        }
        return list;
    }
    function asGetById(id) {
        var root = asRootEl();
        if (root) {
            var el = root.querySelector('#' + asEscapeId(id));
            if (el) return el;
            var portal = asPortalEl();
            if (portal) {
                var pel = portal.querySelector('#' + asEscapeId(id));
                if (pel) return pel;
            }
        }
        return document.getElementById(id);
    }
    function asAppendLayer(node) {
        var portal = asPortalEl();
        if (asRootEl() && portal) {
            portal.appendChild(node);
            return node;
        }
        document.body.appendChild(node);
        return node;
    }
    function asRemoveNode(node) {
        if (node && node.parentNode) node.parentNode.removeChild(node);
    }
    function asIndexHref() {
        return isAsEmbedded() ? 'index.html' : '../index.html';
    }
    function asAssetUrl(url) {
        if (!url) return url;
        if (isAsEmbedded() && typeof url === 'string' && url.indexOf('../') === 0) {
            return url.substring(3);
        }
        return url;
    }
    // 初始化步骤隔离执行：单步异常只记录日志，不阻断其余功能绑定
    function runInitStep(name, step) {
        try {
            step();
        } catch (err) {
            if (window.console && console.error) {
                console.error('[系统设置] 初始化步骤失败：' + name, err);
            }
        }
    }
    // Check if DOM is already loaded
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initAccountSettings);
    } else {
        initAccountSettings();
    }
    
    function initAccountSettings() {
    var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
    
    if (!currentUser.username) {
        // Only redirect if this is the account settings page
        if (window.location.pathname.indexOf('account-settings') !== -1) {
            window.location.href = asIndexHref();
            return;
        }
    }
    
    // Check if account-settings specific elements exist
    var isAccountSettingsPage = !!asGetById('accountUsername');
    
    if (isAccountSettingsPage) {
        document.body.classList.add('page-transition-in');
        setTimeout(function() {
            document.body.classList.remove('page-transition-in');
        }, 500);

        // 各初始化步骤相互隔离：任何一步异常都不会阻断其余功能的事件绑定
        runInitStep('设置管理', function() { SettingsManager.init(); });
        runInitStep('多语言', function() { AccountLangManager.init(); });
        runInitStep('卡片折叠', function() { SettingsManager.initCardCollapse(); });
        runInitStep('顶部导航', function() { bindMinimalistSettingsNav(currentUser); });
        runInitStep('页面事件', initializeEventListeners);
        runInitStep('账户操作按钮', bindAccountActionEvents);
        runInitStep('静态控件', bindSettingsStaticEvents);
        runInitStep('全局主题色', initGlobalThemeColorControls);
        runInitStep('用户信息', loadUserInfo);
        runInitStep('设备信息', loadDeviceInfo);
        runInitStep('登录历史', loadLoginHistory);
        runInitStep('离线模式', checkOfflineModeAndDisableFeatures);
        runInitStep('实验性功能', updateExperimentalFeaturesState);
    }

    // 页面级静态控件：GPU 加速 / 导入导出 / 注销确认 / 协议链接 / 增强功能与全局主题色
    function bindSettingsStaticEvents() {
        bindGpuAccelerationEvents();
        bindExportImportEvents();
        bindDeleteAccountFinalEvents();
        bindAgreementLinkEvents();
        bindEnhancedFeatureControls();
    }

    // 全局主题颜色控件：初始化预览并应用已保存的主题色
    function initGlobalThemeColorControls() {
        updateGlobalThemeColorPreview();
        var savedColor = localStorage.getItem('globalThemeColor');
        if (savedColor) {
            applyGlobalThemeColorToPage(savedColor);
        }
    }

    // 尽早暴露开发者模式入口（fireDevModeEntry 为函数声明，已被提升）：
    // 避免本函数后续大量初始化代码一旦抛错，导致「关于启动器 → 内部版本号」连点入口拿不到该函数
    window.triggerDevModeEntry = fireDevModeEntry;
    // 供「关于启动器 → 开发者调试」集中入口一键启用/关闭所有小游戏成就（复用同款确认弹窗）
    window.devToggleAllAchievements = showToggleAchievementsConfirmModal;

    // 开发者模式隐藏入口：登录页 / 游戏中心 / 系统设置页左上角 Logo 连点 5 次触发（所有页面生效）
    initDevModeLogoTrigger();

    // ===== 关于启动器内嵌系统设置接口 =====
    // 由 index.html 在「关于启动器」弹窗中克隆模板并初始化
    window.initAboutSystemSettingsEmbedded = function(rootEl) {
        if (!rootEl || rootEl._asInited) return;
        rootEl._asInited = true;
        currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
        runInitStep('设置管理', function() { SettingsManager.init(); });
        runInitStep('多语言', function() { AccountLangManager.init(); });
        runInitStep('卡片折叠', function() { SettingsManager.initCardCollapse(); });
        runInitStep('页面事件', initializeEventListeners);
        runInitStep('账户操作按钮', bindAccountActionEvents);
        runInitStep('静态控件', bindSettingsStaticEvents);
        runInitStep('全局主题色', initGlobalThemeColorControls);
        runInitStep('用户信息', loadUserInfo);
        runInitStep('设备信息', loadDeviceInfo);
        runInitStep('登录历史', loadLoginHistory);
        runInitStep('离线模式', checkOfflineModeAndDisableFeatures);
        runInitStep('实验性功能', updateExperimentalFeaturesState);
    };

    // 每次打开内嵌设置页时刷新用户相关数据（登录/切换账号后保持最新）
    window.refreshAboutSystemSettingsEmbedded = function() {
        var rootEl = asRootEl();
        if (!rootEl || !rootEl._asInited) return;
        currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
        loadUserInfo();
        loadDeviceInfo();
        loadLoginHistory();
        checkOfflineModeAndDisableFeatures();
        updateExperimentalFeaturesState();
        checkDevModeStatus();
    };

    // 关于启动器页签切换系统设置分区（含实验室风险提示逻辑）
    window.aboutSystemSettingsSwitchSection = function(sectionId) {
        if (sectionId === 'experimental') {
            var isDisabled = localStorage.getItem('experimentalFeaturesDisabled') === 'true';
            var hasRead = localStorage.getItem('experimentalWarningRead') === 'true';
            if (isDisabled || !hasRead) {
                showExperimentalWarningModal();
                return false;
            }
        }
        switchSection(sectionId);
        return true;
    };
    
    function loadUserInfo() {
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var user = users.find(function(u) {
            return u.username === currentUser.username;
        });
        
        if (user) {
            asGetById('sidebarUsername').textContent = user.username;
            asGetById('sidebarUid').textContent = 'UID: ' + (user.userId || '---');
            asGetById('accountUsername').value = user.username;
            asGetById('accountUid').value = user.userId || '---';
            
            if (user.createdAt) {
                asGetById('accountRegTime').value = formatDate(user.createdAt);
            }
            
            applyContactUI('email', user.email || '');
            applyContactUI('phone', user.phone || '');
            
            if (user.userProfile && user.userProfile.language) {
                SettingsManager.set('language', user.userProfile.language);
            }
            
            // 加载并显示头像
            updateAvatarDisplay();
            // 更新左上角头像
            updateSidebarAvatar(user);
            
            // 同步头像到其他页面
            syncAvatarToAllPages(user);
        }
        
        loadVersionInfo();
        
        var darkMode = SettingsManager.get('darkMode');
        if (darkMode) {
            document.body.classList.add('dark-mode');
        } else {
            document.body.classList.remove('dark-mode');
        }
        
        loadUserSettings();
        
        // 加载背景设置
        loadBackgroundSettings();
        
        checkDevModeStatus();
    }
    
    function checkDevModeStatus() {
        if (isDevModeEnabled()) {
            var toggleBtn = asGetById('toggleAllAchievementsBtn');
            if (toggleBtn) {
                toggleBtn.style.display = 'flex';
            }

            // 开发者模式下显示侧边栏「开发测试」菜单组
            var devModeGroup = asGetById('devModeGroup');
            if (devModeGroup) {
                devModeGroup.style.display = 'block';
            }
        } else {
            var toggleBtn = asGetById('toggleAllAchievementsBtn');
            if (toggleBtn) {
                toggleBtn.style.display = 'none';
            }

            var devModeGroup = asGetById('devModeGroup');
            if (devModeGroup) {
                devModeGroup.style.display = 'none';
            }
        }
    }
    
    function initializeEventListeners() {
        // 返回按钮点击事件
        const backButton = asGetById('backButton');
        if (backButton) {
            backButton.addEventListener('click', function() {
                goBack();
            });
        }
        
        // 移动端菜单按钮点击事件
        const mobileMenuBtn = asGetById('asMobileMenuBtn') || asGetById('uiMinMobileMenuBtn');
        const mobileNavMenu = asGetById('mobileNavMenu');
        const sidebarBackdrop = asGetById('sidebarBackdrop');
        
        function toggleMobileNav(show) {
            if (show) {
                mobileNavMenu.classList.add('show');
                if (sidebarBackdrop) {
                    sidebarBackdrop.classList.add('show');
                }
                document.body.style.overflow = 'hidden';
                generateMobileNavMenu();
            } else {
                mobileNavMenu.classList.remove('show');
                if (sidebarBackdrop) {
                    sidebarBackdrop.classList.remove('show');
                }
                document.body.style.overflow = '';
            }
        }
        
        if (mobileMenuBtn && mobileNavMenu) {
            // 点击菜单按钮切换移动端多级菜单显示/隐藏
            mobileMenuBtn.addEventListener('click', function(e) {
                e.stopPropagation();
                const isShowing = mobileNavMenu.classList.contains('show');
                toggleMobileNav(!isShowing);
            });
            
            // 点击遮罩层关闭菜单
            if (sidebarBackdrop) {
                sidebarBackdrop.addEventListener('click', function() {
                    toggleMobileNav(false);
                });
            }
            
            // 点击菜单外部关闭菜单
            document.addEventListener('click', function(e) {
                if (!mobileNavMenu.contains(e.target) && !mobileMenuBtn.contains(e.target) && mobileNavMenu.classList.contains('show')) {
                    toggleMobileNav(false);
                }
            });
            
            // 阻止touchmove事件冒泡，避免移动端菜单滚动穿透
            mobileNavMenu.addEventListener('touchmove', function(e) {
                e.stopPropagation();
            }, { passive: true });
            
            // 确保菜单显示时可以正常滚动
            mobileNavMenu.addEventListener('touchstart', function(e) {
                e.stopPropagation();
            }, { passive: true });
            
            // 返回按钮点击事件
            var mobileNavBackBtn = asGetById('mobileNavBackBtn');
            if (mobileNavBackBtn) {
                mobileNavBackBtn.addEventListener('click', function(e) {
                    e.stopPropagation();
                    // 先关闭菜单，然后返回
                    toggleMobileNav(false);
                    setTimeout(function() {
                        goBack();
                    }, 300);
                });
            }
        }
        
        asQueryAll('.menu-item').forEach(function(item) {
            item.addEventListener('click', function() {
                var section = this.getAttribute('data-section');
                if (section === 'experimental') {
                    var isDisabled = localStorage.getItem('experimentalFeaturesDisabled') === 'true';
                    var hasRead = localStorage.getItem('experimentalWarningRead') === 'true';
                    
                    if (isDisabled || !hasRead) {
                        showExperimentalWarningModal();
                    } else {
                        switchSection('experimental');
                    }
                } else {
                    switchSection(section);
                }
            });
        });
        
        asGetById('editUsernameBtn').addEventListener('click', function() {
            showEditModal('username');
        });
        
        asGetById('copyUidBtn').addEventListener('click', function() {
            var uid = asGetById('accountUid').value;
            if (uid && uid !== '---') {
                navigator.clipboard.writeText(uid).then(function() {
                    showAlert('UID已复制到剪贴板');
                }).catch(function() {
                    showAlert('复制失败，请手动复制');
                });
            }
        });
        
        asGetById('copyRegTimeBtn').addEventListener('click', function() {
            var regTime = asGetById('accountRegTime').value;
            if (regTime && regTime !== '---') {
                navigator.clipboard.writeText(regTime).then(function() {
                    showAlert('注册时间已复制到剪贴板');
                }).catch(function() {
                    showAlert('复制失败，请手动复制');
                });
            }
        });
        
        asGetById('bindEmailBtn').addEventListener('click', function() {
            var currentEmail = asGetById('accountEmail').value;
            if (currentEmail && currentEmail !== '未绑定') {
                unbindContact('email');
            } else {
                startContactChange('email');
            }
        });
        
        asGetById('bindPhoneBtn').addEventListener('click', function() {
            var currentPhone = asGetById('accountPhone').value;
            if (currentPhone && currentPhone !== '未绑定') {
                unbindContact('phone');
            } else {
                startContactChange('phone');
            }
        });

        // 修改已绑定的邮箱 / 手机号：密码验证 → 验证码 → 设置新值
        var changeEmailBtn = asGetById('changeEmailBtn');
        if (changeEmailBtn) {
            changeEmailBtn.addEventListener('click', function() {
                startContactChange('email');
            });
        }
        var changePhoneBtn = asGetById('changePhoneBtn');
        if (changePhoneBtn) {
            changePhoneBtn.addEventListener('click', function() {
                startContactChange('phone');
            });
        }
        
        asGetById('accountBio').addEventListener('input', function() {
            updateBioCount();
        });
        
        asQueryAll('.avatar-option').forEach(function(option) {
            option.addEventListener('click', function() {
                var avatar = this.getAttribute('data-avatar');
                updateAvatar(avatar);
                saveAvatar(avatar);
            });
        });
        
        asGetById('uploadAvatarBtn').addEventListener('click', function() {
            asGetById('avatarUpload').click();
        });
        
        asGetById('avatarUpload').addEventListener('change', function(e) {
            handleAvatarUpload(e);
        });
        
        asGetById('verifyPasswordBtn').addEventListener('click', function() {
            verifyPassword();
        });
        
        asGetById('setNewPasswordCancel').addEventListener('click', function() {
            hideSetNewPasswordModal();
        });
        
        asGetById('setNewPasswordConfirm').addEventListener('click', function() {
            updatePassword();
        });
        
        asGetById('passwordVerificationCancel').addEventListener('click', function() {
            hidePasswordVerificationModal();
        });
        
        asGetById('passwordVerificationConfirm').addEventListener('click', function() {
            verifyPasswordForAction();
        });
        
        asGetById('twoFactorAuthCancel').addEventListener('click', function() {
            hideTwoFactorAuthModal();
        });
        
        asGetById('twoFactorAuthConfirm').addEventListener('click', function() {
            setupTwoFactorAuth();
        });
        
        asGetById('changeTwoFactorPinBtn').addEventListener('click', function() {
            // 先验证PIN码
            showVerifyTwoFactorPinModal('changePin');
        });
        
        asGetById('updateSecurityQuestionsBtn').addEventListener('click', function() {
            // 先验证PIN码
            showVerifyTwoFactorPinModal('updateSecurityQuestions');
        });
        
        asGetById('verifyTwoFactorPinCancel').addEventListener('click', function() {
            hideVerifyTwoFactorPinModal();
        });
        
        asGetById('verifyTwoFactorPinConfirm').addEventListener('click', function() {
            verifyTwoFactorPin();
        });
        
        asGetById('changeTwoFactorPinCancel').addEventListener('click', function() {
            hideChangeTwoFactorPinModal();
        });
        
        asGetById('changeTwoFactorPinConfirm').addEventListener('click', function() {
            changeTwoFactorPin();
        });
        
        asGetById('updateSecurityQuestionsCancel').addEventListener('click', function() {
            hideUpdateSecurityQuestionsModal();
        });
        
        asGetById('updateSecurityQuestionsConfirm').addEventListener('click', function() {
            updateSecurityQuestions();
        });
        
        // 初始化两步验证状态（按用户隔离）
        var twoFactorEnabled = currentUser.twoFactorAuth && currentUser.twoFactorAuth.enabled;
        asGetById('twoFactorAuth').checked = twoFactorEnabled;
        if (twoFactorEnabled) {
            asGetById('twoFactorActions').style.display = 'block';
        }
        
        // 初始化登录PIN验证功能状态
        var loginPinAuthEnabled = currentUser.twoFactorAuth && currentUser.twoFactorAuth.loginPinEnabled;
        asGetById('loginPinAuth').checked = loginPinAuthEnabled;
        
        asGetById('loginPinAuth').addEventListener('change', function() {
            var enabled = this.checked;
            if (enabled && !twoFactorEnabled) {
                this.checked = false;
                showAlert('请先启用两步验证');
                return;
            }
            // 保存设置到twoFactorAuth对象中
            var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
            var userIndex = users.findIndex(function(user) {
                return user.username === currentUser.username;
            });
            if (userIndex !== -1) {
                if (!users[userIndex].twoFactorAuth) {
                    users[userIndex].twoFactorAuth = {};
                }
                users[userIndex].twoFactorAuth.loginPinEnabled = enabled;
                localStorage.setItem('registeredUsers', JSON.stringify(users));
            }
        });
        
        asGetById('twoFactorAuth').addEventListener('change', function() {
            var enabled = this.checked;
            if (enabled) {
                // 先重置为未选中状态，只有验证通过后才真正启用
                this.checked = false;
                // 启用两步验证，先验证账号密码
                showPasswordVerificationModal('twoFactorAuth');
            } else {
                // 先重置为选中状态，只有验证通过后才真正禁用
                this.checked = true;
                // 禁用两步验证，先验证PIN码
                showVerifyTwoFactorPinModal('disableTwoFactorAuth');
            }
        });
        
        asQueryAll('.toggle-switch input[type="checkbox"]').forEach(function(toggle) {
            toggle.addEventListener('change', function() {
                var setting = this.id;
                var value = this.checked;
                
                // 特殊处理GPU加速设置
                if (setting === 'gpuAcceleration' && value) {
                    showGpuAccelerationConfirmModal();
                } else {
                    saveSetting(setting, value);
                }
                
                // 页面时钟开关变化时更新子功能可见性
                if (setting === 'pageClockEnabled') {
                    updatePageClockSubFeaturesVisibility();
                    if (!value) {
                        saveSetting('pageClockTimedStart', false);
                        var timedStartToggle = asGetById('pageClockTimedStart');
                        if (timedStartToggle) {
                            timedStartToggle.checked = false;
                        }
                        updatePageClockSubFeaturesVisibility();
                    }
                }
                
                // 定时开启开关变化时更新选项可见性
                if (setting === 'pageClockTimedStart') {
                    updatePageClockSubFeaturesVisibility();
                }
            });
        });
        
        asQueryAll('.volume-item input[type="range"]').forEach(function(slider) {
            slider.addEventListener('input', function() {
                var value = this.value;
                var valueSpan = this.nextElementSibling;
                valueSpan.textContent = value + '%';
            });
            
            // 添加change事件监听器，实现自动保存
            slider.addEventListener('change', function() {
                var setting = this.id;
                var value = parseInt(this.value);
                saveSetting(setting, value);
            });
        });
        
        // 定时开启时间输入框事件处理
        var timedStartMinutes = asGetById('timedStartMinutes');
        var timedStartSeconds = asGetById('timedStartSeconds');
        
        function validateTimedStartTime() {
            var minutes = parseInt(timedStartMinutes.value) || 0;
            var seconds = parseInt(timedStartSeconds.value) || 0;
            
            if (minutes < 0) minutes = 0;
            if (seconds < 0) seconds = 0;
            if (minutes > 59) minutes = 59;
            if (seconds > 59) seconds = 59;
            
            if (minutes === 0 && seconds === 0) {
                seconds = 1;
            }
            
            timedStartMinutes.value = minutes;
            timedStartSeconds.value = seconds;
            
            saveSetting('timedStartMinutes', minutes);
            saveSetting('timedStartSeconds', seconds);
        }
        
        if (timedStartMinutes) {
            timedStartMinutes.addEventListener('input', function() {
                var val = parseInt(this.value);
                if (val > 59) this.value = 59;
                if (val < 0) this.value = 0;
            });
            timedStartMinutes.addEventListener('change', validateTimedStartTime);
        }
        
        if (timedStartSeconds) {
            timedStartSeconds.addEventListener('input', function() {
                var val = parseInt(this.value);
                if (val > 59) this.value = 59;
                if (val < 0) this.value = 0;
            });
            timedStartSeconds.addEventListener('change', validateTimedStartTime);
        }
        
        asQueryAll('.theme-option').forEach(function(option) {
            option.addEventListener('click', function() {
                if (this.id === 'moreThemesBtn') {
                    openMoreThemesModal();
                    return;
                }
                var theme = this.getAttribute('data-theme');
                setTheme(theme);
            });
        });

        // 更多主题弹窗事件绑定
        bindMoreThemesModal();
        bindThemeVersionModal();
        
        asGetById('languageSelect').addEventListener('change', function() {
            var language = this.value;
            setLanguage(language);
        });
        
        asQueryAll('.color-mode-btn').forEach(function(btn) {
            btn.addEventListener('click', function() {
                asQueryAll('.color-mode-btn').forEach(function(b) {
                    b.classList.remove('active');
                });
                this.classList.add('active');
                
                var mode = this.getAttribute('data-mode');
                var rgbControls = asGetById('rgbControls');
                var paletteControls = asGetById('paletteControls');
                
                if (mode === 'rgb') {
                    rgbControls.style.display = 'flex';
                    paletteControls.style.display = 'none';
                } else {
                    rgbControls.style.display = 'none';
                    paletteControls.style.display = 'flex';
                }
            });
        });
        
        asQueryAll('.color-swatch').forEach(function(swatch) {
            swatch.addEventListener('click', function() {
                asQueryAll('.color-swatch').forEach(function(s) {
                    s.classList.remove('selected');
                });
                this.classList.add('selected');
                
                var color = this.getAttribute('data-color');
                asGetById('customColorPicker').value = color;
                updateThemePreview();
            });
        });
        
        asGetById('customColorPicker').addEventListener('input', function() {
            asQueryAll('.color-swatch').forEach(function(s) {
                s.classList.remove('selected');
            });
            updateThemePreview();
        });
        
        asGetById('redSlider').addEventListener('input', function() {
            asGetById('redValue').textContent = this.value;
            updateThemePreview();
        });
        
        asGetById('greenSlider').addEventListener('input', function() {
            asGetById('greenValue').textContent = this.value;
            updateThemePreview();
        });
        
        asGetById('blueSlider').addEventListener('input', function() {
            asGetById('blueValue').textContent = this.value;
            updateThemePreview();
        });
        
        asGetById('opacitySlider').addEventListener('input', function() {
            asGetById('opacityValue').textContent = Math.round(this.value * 100) + '%';
            updateThemePreview();
        });
        
        asGetById('contrastSlider').addEventListener('input', function() {
            asGetById('contrastValue').textContent = Math.round(this.value * 100) + '%';
            updateThemePreview();
        });
        
        asGetById('applyCustomTheme').addEventListener('click', function() {
            applyCustomThemeSettings();
        });
        
        asGetById('resetCustomTheme').addEventListener('click', function() {
            resetCustomTheme();
        });
        
        // 毛玻璃主题设置事件监听器
        var glassOpacitySlider = asGetById('glassOpacitySlider');
        if (glassOpacitySlider) {
            glassOpacitySlider.addEventListener('input', function() {
                var value = this.value;
                asGetById('glassOpacityValue').textContent = Math.round(value * 100) + '%';
                updateGlassThemePreview();
            });
        }
        
        var glassBlurSlider = asGetById('glassBlurSlider');
        if (glassBlurSlider) {
            glassBlurSlider.addEventListener('input', function() {
                var value = this.value;
                asGetById('glassBlurValue').textContent = value + 'px';
                updateGlassThemePreview();
            });
        }
        
        // 毛玻璃主题按钮事件
        var applyGlassTheme = asGetById('applyGlassTheme');
        if (applyGlassTheme) {
            applyGlassTheme.addEventListener('click', function() {
                saveGlassTheme();
            });
        }
        
        var resetGlassThemeBtn = asGetById('resetGlassTheme');
        if (resetGlassThemeBtn) {
            resetGlassThemeBtn.addEventListener('click', function() {
                resetGlassTheme();
            });
        }
        
        // 自定义背景设置事件监听器
        asGetById('uploadBackgroundBtn').addEventListener('click', function() {
            asGetById('backgroundUpload').click();
        });
        
        asGetById('backgroundUpload').addEventListener('change', function(e) {
            handleBackgroundUpload(e);
        });
        
        asGetById('backgroundOpacity').addEventListener('input', function() {
            asGetById('opacityValue').textContent = Math.round(this.value * 100) + '%';
        });
        
        asGetById('backgroundBlur').addEventListener('input', function() {
            asGetById('blurValue').textContent = this.value + 'px';
        });
        
        asGetById('applyBackground').addEventListener('click', function() {
            saveBackgroundSettings();
        });
        
        asGetById('resetBackground').addEventListener('click', function() {
            resetBackgroundSettings();
        });
        
        // 预设背景功能事件监听器
        asGetById('presetBackgroundBtn').addEventListener('click', function() {
            openPresetBackgroundModal();
        });
        
        asGetById('closePresetModal').addEventListener('click', function() {
            closePresetBackgroundModal();
        });
        
        asGetById('presetBackgroundModal').addEventListener('click', function(e) {
            if (e.target === this) {
                closePresetBackgroundModal();
            }
        });
        
        asGetById('presetSourceToggle').addEventListener('change', function(e) {
            switchPresetSource(e.target.checked);
        });
        
        asGetById('confirmPresetBtn').addEventListener('click', function() {
            confirmPresetBackground();
        });
        
        asGetById('cancelPresetBtn').addEventListener('click', function() {
            cancelPresetBackground();
        });
        
        asGetById('changeDefaultBgBtn').addEventListener('click', function() {
            openDefaultBackgroundModal();
        });
        
        asGetById('closeDefaultBgModal').addEventListener('click', function() {
            closeDefaultBackgroundModal();
        });
        
        asGetById('defaultBackgroundModal').addEventListener('click', function(e) {
            if (e.target === this) {
                closeDefaultBackgroundModal();
            }
        });
        
        asGetById('confirmDefaultBgBtn').addEventListener('click', function() {
            confirmDefaultBackground();
        });
        
        asGetById('cancelDefaultBgBtn').addEventListener('click', function() {
            closeDefaultBackgroundModal();
        });
        
        initPresetBackgroundTouchSupport();
        
        asGetById('exportDataBtn').addEventListener('click', function() {
            // 清空密码输入框
            asGetById('verifyPassword').value = '';
            // 显示验证模态窗口
            asGetById('exportDataVerifyModal').style.display = 'flex';
            setTimeout(function() {
                asGetById('exportDataVerifyModal').classList.add('show');
            }, 100);
        });
        
        asGetById('importDataBtn').addEventListener('click', function() {
            // 显示导入数据模态窗口
            asGetById('importDataModal').style.display = 'flex';
            setTimeout(function() {
                asGetById('importDataModal').classList.add('show');
            }, 100);
        });
        
        asGetById('deleteAccountBtn').addEventListener('click', function() {
            showDeleteAccountConfirmModal();
        });
        
        asGetById('logoutBtn').addEventListener('click', function() {
            showLogoutConfirmModal();
        });
        
        asGetById('resetSettingsBtn').addEventListener('click', function() {
            showResetSettingsConfirmModal();
        });
        
        asGetById('toggleAllAchievementsBtn').addEventListener('click', function() {
            showToggleAchievementsConfirmModal();
        });
        
        asGetById('toggleAchievementsCancel').addEventListener('click', function() {
            hideToggleAchievementsConfirmModal();
        });
        
        asGetById('toggleAchievementsConfirm').addEventListener('click', function() {
            hideToggleAchievementsConfirmModal();
            toggleAllAchievements();
        });
        
        asGetById('toggleAchievementsConfirmModal').addEventListener('click', function(e) {
            if (e.target === this) {
                hideToggleAchievementsConfirmModal();
            }
        });


        
        // 个人资料保存按钮
        asGetById('saveProfileBtn').addEventListener('click', function() {
            var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
            var userIndex = users.findIndex(function(user) {
                return user.username === currentUser.username;
            });
            
            if (userIndex !== -1) {
                if (!users[userIndex].userProfile) {
                    users[userIndex].userProfile = {};
                }
                
                var userProfile = users[userIndex].userProfile;
                var bio = asGetById('accountBio').value.trim();
                userProfile.bio = bio;
                
                localStorage.setItem('registeredUsers', JSON.stringify(users));
                showAlert('个性签名已保存');
            }
        });
        
        // 保存头像设置按钮
        asGetById('saveAvatarBtn').addEventListener('click', function() {
            var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
            var userIndex = users.findIndex(function(user) {
                return user.username === currentUser.username;
            });
            
            if (userIndex !== -1) {
                if (!users[userIndex].userProfile) {
                    users[userIndex].userProfile = {};
                }
                
                // 头像设置已经在选择时自动保存，这里只需要显示提示
                showAlert('头像设置已保存');
            }
        });
        
        // 声音设置保存按钮
        asGetById('saveSoundBtn').addEventListener('click', function() {
            var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
            var userIndex = users.findIndex(function(user) {
                return user.username === currentUser.username;
            });
            
            if (userIndex !== -1) {
                if (!users[userIndex].userProfile) {
                    users[userIndex].userProfile = {};
                }
                
                var userProfile = users[userIndex].userProfile;
                userProfile.notificationVolume = parseInt(asGetById('notificationVolume').value);
                userProfile.messageVolume = parseInt(asGetById('messageVolume').value);
                
                localStorage.setItem('registeredUsers', JSON.stringify(users));
                showAlert('声音设置已保存');
            }
        });
        
        asGetById('disableEnhancedFeaturesConfirm').addEventListener('click', function() {
            hideDisableEnhancedFeaturesConfirm();
            doToggleEnhancedFeatures();
        });
        
        asGetById('disableEnhancedFeaturesCancel').addEventListener('click', function() {
            hideDisableEnhancedFeaturesConfirm();
        });
        
        asGetById('editCancel').addEventListener('click', function() {
            hideEditModal();
        });
        
        asGetById('editConfirm').addEventListener('click', function() {
            confirmEdit();
        });
        
        asGetById('bindCancel').addEventListener('click', function() {
            hideBindModal();
        });
        
        asGetById('bindConfirm').addEventListener('click', function() {
            confirmBind();
        });
        
        asGetById('termsAgreementCancel').addEventListener('click', function() {
            hideTermsAgreementModal();
        });
        
        asGetById('termsAgreementReject').addEventListener('click', function() {
            showRejectTermsConfirmModal();
        });
        
        asGetById('rejectTermsCancel').addEventListener('click', function() {
            hideRejectTermsConfirmModal();
        });
        
        asGetById('rejectTermsConfirm').addEventListener('click', function() {
            confirmRejectTerms();
        });
        
        asGetById('unbindCancel').addEventListener('click', function() {
            hideUnbindConfirmModal();
        });
        
        asGetById('unbindConfirm').addEventListener('click', function() {
            confirmUnbind();
        });
        
        asGetById('unbindConfirmModal').addEventListener('click', function(e) {
            if (e.target === this) {
                hideUnbindConfirmModal();
            }
        });
        
        asGetById('experimentalWarningCancel').addEventListener('click', function() {
            hideExperimentalWarningModal();
        });
        
        asGetById('experimentalWarningConfirm').addEventListener('click', function() {
            hideExperimentalWarningModal();
            localStorage.setItem('experimentalWarningRead', 'true');
            localStorage.removeItem('experimentalFeaturesDisabled');
            switchSection('experimental');
            updateExperimentalFeaturesState();
        });
        
        asGetById('experimentalWarningModal').addEventListener('click', function(e) {
            if (e.target === this) {
                hideExperimentalWarningModal();
            }
        });
        
        var disableBtn = asGetById('disableExperimentalBtn');
        if (disableBtn) {
            disableBtn.addEventListener('click', function() {
                var isDisabled = localStorage.getItem('experimentalFeaturesDisabled') === 'true';
                if (isDisabled) {
                    showExperimentalWarningModal();
                } else {
                    showDisableExperimentalConfirmModal();
                }
            });
        }
        
        var disableCancel = asGetById('disableExperimentalCancel');
        if (disableCancel) {
            disableCancel.addEventListener('click', function() {
                hideDisableExperimentalConfirmModal();
            });
        }
        
        var disableConfirm = asGetById('disableExperimentalConfirm');
        if (disableConfirm) {
            disableConfirm.addEventListener('click', function() {
                disableAllExperimentalFeatures();
                hideDisableExperimentalConfirmModal();
            });
        }
        
        var disableModal = asGetById('disableExperimentalConfirmModal');
        if (disableModal) {
            disableModal.addEventListener('click', function(e) {
                if (e.target === this) {
                    hideDisableExperimentalConfirmModal();
                }
            });
        }
        
        initQuickNavMenu();
        initSettingsMobileNavDrawer();
    }

    // ==================== 移动端侧边栏菜单（≤768px） ====================
    var _settingsMobileDrawerInited = false;

    function initSettingsMobileNavDrawer() {
        if (_settingsMobileDrawerInited) return;
        var btn = asGetById('uiMinMobileMenuBtn');
        var drawer = asGetById('uiMinDrawer');
        var overlay = asGetById('uiMinDrawerOverlay');
        var closeBtn = asGetById('uiMinDrawerClose');
        if (!btn || !drawer || !overlay || !closeBtn) return;
        _settingsMobileDrawerInited = true;

        var savedOverflow = null;

        function lockBodyScroll(lock) {
            try {
                if (lock) {
                    savedOverflow = document.body.style.overflow;
                    document.body.style.overflow = 'hidden';
                } else if (savedOverflow !== null) {
                    document.body.style.overflow = savedOverflow;
                    savedOverflow = null;
                }
            } catch (e) {}
        }

        function openDrawer() {
            // 桌面宽度下按钮本身隐藏，此处为双保险
            if (window.innerWidth > 768) return;
            renderSettingsMobileDrawerContent();
            drawer.classList.add('open');
            overlay.classList.add('open');
            drawer.setAttribute('aria-hidden', 'false');
            btn.setAttribute('aria-expanded', 'true');
            lockBodyScroll(true);
        }

        function closeDrawer() {
            drawer.classList.remove('open');
            overlay.classList.remove('open');
            drawer.setAttribute('aria-hidden', 'true');
            btn.setAttribute('aria-expanded', 'false');
            lockBodyScroll(false);
        }

        btn.addEventListener('click', function(e) {
            e.stopPropagation();
            if (drawer.classList.contains('open')) closeDrawer();
            else openDrawer();
        });
        closeBtn.addEventListener('click', closeDrawer);
        overlay.addEventListener('click', closeDrawer);
        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape' && drawer.classList.contains('open')) closeDrawer();
        });
        // 旋转屏幕或拉宽窗口回到桌面布局时自动收起
        window.addEventListener('resize', function() {
            if (window.innerWidth > 768 && drawer.classList.contains('open')) closeDrawer();
        });
        window.closeMobileNavDrawer = closeDrawer;
    }

    // 根据顶部导航栏实时 DOM 渲染侧边栏内容（每次打开时重新生成，
    // 自动适配 active 状态与后续变更）
    function renderSettingsMobileDrawerContent() {
        var navBox = asGetById('uiMinDrawerNav');
        var actionBox = asGetById('uiMinDrawerActions');
        var userBox = asGetById('uiMinDrawerUser');
        if (!navBox) return;
        navBox.innerHTML = '';
        if (actionBox) actionBox.innerHTML = '';
        if (userBox) userBox.innerHTML = '';

        var drawerVersion = asGetById('uiMinDrawerVersion');
        var topVersion = asGetById('uiMinVersion');
        if (drawerVersion && topVersion) drawerVersion.textContent = topVersion.textContent || '';

        function createRow(iconClass, text, opts) {
            opts = opts || {};
            var row = document.createElement('button');
            row.type = 'button';
            row.className = 'ui-min-drawer-item';
            if (opts.active) row.classList.add('active');
            var icon = document.createElement('i');
            icon.className = iconClass || 'fas fa-circle';
            var label = document.createElement('span');
            label.className = 'ui-min-drawer-label';
            label.textContent = text || '';
            row.appendChild(icon);
            row.appendChild(label);
            if (opts.chev) {
                var chev = document.createElement('i');
                chev.className = 'fas fa-chevron-down ui-min-drawer-chev';
                row.appendChild(chev);
            }
            return row;
        }

        function createSectionTitle(text) {
            var t = document.createElement('div');
            t.className = 'ui-min-drawer-section-title';
            t.textContent = text;
            return t;
        }

        function createDivider() {
            var d = document.createElement('div');
            d.className = 'ui-min-drawer-divider';
            return d;
        }

        // 代理触发顶部导航栏真实元素的点击事件，随后收起侧边栏
        function proxyClick(realEl) {
            return function(e) {
                e.stopPropagation();
                try {
                    if (realEl && typeof realEl.click === 'function') realEl.click();
                } catch (err) {}
                closeMobileNavDrawerSafe();
            };
        }

        function closeMobileNavDrawerSafe() {
            if (window.closeMobileNavDrawer) window.closeMobileNavDrawer();
        }

        // 1) 主导航条目（含多级菜单，多级菜单渲染为手风琴）
        var centerNav = asQuery('#uiMinTopnav .ui-min-topnav-center');
        if (centerNav) {
            Array.prototype.forEach.call(centerNav.children, function(child) {
                if (child.classList.contains('ui-min-dropdown-menu')) {
                    var group = document.createElement('div');
                    group.className = 'ui-min-drawer-group';

                    var realHeader = child.querySelector('.ui-min-nav-item');
                    var headerIcon = realHeader ? realHeader.querySelector('i') : null;
                    var headerLabel = realHeader ? realHeader.querySelector('span') : null;
                    var subItems = child.querySelectorAll('.ui-min-dropdown-item');

                    var hasActiveSub = false;
                    for (var s = 0; s < subItems.length; s++) {
                        if (subItems[s].classList.contains('active')) hasActiveSub = true;
                    }

                    var headerRow = createRow(
                        headerIcon ? headerIcon.className : 'fas fa-folder',
                        headerLabel ? headerLabel.textContent : '',
                        {
                            active: !!(realHeader && realHeader.classList.contains('active')),
                            chev: true
                        }
                    );
                    headerRow.addEventListener('click', function(e) {
                        e.stopPropagation();
                        group.classList.toggle('open');
                    });
                    group.appendChild(headerRow);

                    var sub = document.createElement('div');
                    sub.className = 'ui-min-drawer-sub';
                    Array.prototype.forEach.call(subItems, function(realSub) {
                        var subIcon = realSub.querySelector('i');
                        var subLabel = realSub.querySelector('span');
                        var subRow = createRow(
                            subIcon ? subIcon.className : 'fas fa-circle',
                            subLabel ? subLabel.textContent : '',
                            { active: realSub.classList.contains('active') }
                        );
                        subRow.addEventListener('click', proxyClick(realSub));
                        sub.appendChild(subRow);
                    });
                    group.appendChild(sub);

                    // 当前所在分组默认展开
                    if ((realHeader && realHeader.classList.contains('active')) || hasActiveSub) {
                        group.classList.add('open');
                    }
                    navBox.appendChild(group);
                } else if (child.classList.contains('ui-min-nav-item')) {
                    var iconEl = child.querySelector('i');
                    var labelEl = child.querySelector('span');
                    var row = createRow(
                        iconEl ? iconEl.className : 'fas fa-circle',
                        labelEl ? labelEl.textContent : '',
                        { active: child.classList.contains('active') }
                    );
                    row.addEventListener('click', proxyClick(child));
                    navBox.appendChild(row);
                }
            });
        }

        // 2) 快捷功能：返回到启动器 + 搜索设置
        if (actionBox) {
            actionBox.appendChild(createDivider());
            actionBox.appendChild(createSectionTitle('快捷功能'));

            var homeRow = createRow('fas fa-rocket', '返回到启动器', {});
            homeRow.addEventListener('click', function(e) {
                e.stopPropagation();
                closeMobileNavDrawerSafe();
                // 保留游戏中心会话，直接回到启动器主界面
                window.location.href = asIndexHref();
            });
            actionBox.appendChild(homeRow);

            var searchBtn = asGetById('settingsSearchBtn');
            if (searchBtn) {
                var searchRow = createRow('fas fa-search', '搜索设置', {});
                searchRow.addEventListener('click', proxyClick(searchBtn));
                actionBox.appendChild(searchRow);
            }
        }

        // 3) 用户信息卡片 + 账号操作（退回至登录页 / 退出登录）
        if (userBox) {
            var userArea = asGetById('uiMinUserArea');
            if (userArea) {
                userBox.appendChild(createDivider());
                userBox.appendChild(createSectionTitle('账号'));

                var card = document.createElement('div');
                card.className = 'ui-min-drawer-user-card';
                var realAvatar = userArea.querySelector('.ui-min-user-avatar');
                if (realAvatar) {
                    var avatarClone = realAvatar.cloneNode(true);
                    var clonedBadge = avatarClone.querySelector('.ui-min-level-badge');
                    if (clonedBadge) clonedBadge.removeAttribute('id');
                    card.appendChild(avatarClone);
                }
                var meta = document.createElement('div');
                meta.className = 'ui-min-drawer-user-meta';
                var nameEl = asGetById('uiMinUsername');
                var idEl = asGetById('uiMinUserId');
                var name = document.createElement('div');
                name.className = 'ui-min-drawer-user-name';
                name.textContent = (nameEl && nameEl.textContent) || '未登录';
                var idLine = document.createElement('div');
                idLine.className = 'ui-min-drawer-user-id';
                idLine.textContent = (idEl && idEl.textContent) || 'ID: ---';
                meta.appendChild(name);
                meta.appendChild(idLine);
                card.appendChild(meta);
                userBox.appendChild(card);

                var userDropdown = asGetById('uiMinUserDropdown');
                if (userDropdown) {
                    Array.prototype.forEach.call(
                        userDropdown.querySelectorAll('.ui-min-dropdown-item[data-action]'),
                        function(realAction) {
                            var aIcon = realAction.querySelector('i');
                            var aLabel = realAction.querySelector('span');
                            var uRow = createRow(
                                aIcon ? aIcon.className : 'fas fa-circle',
                                aLabel ? aLabel.textContent : '',
                                {}
                            );
                            uRow.addEventListener('click', proxyClick(realAction));
                            userBox.appendChild(uRow);
                        }
                    );
                }
            }
        }
    }

    function initQuickNavMenu() {
        var quickNavBtn = asGetById('quickNavBtn');
        var quickNavDropdown = asGetById('quickNavDropdown');
        
        if (!quickNavBtn || !quickNavDropdown) return;
        
        quickNavBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            quickNavDropdown.classList.toggle('show');
            quickNavBtn.classList.toggle('active');
            
            if (quickNavDropdown.classList.contains('show')) {
                generateQuickNavMenu();
            }
        });
        
        document.addEventListener('click', function(e) {
            if (!quickNavBtn.contains(e.target) && !quickNavDropdown.contains(e.target)) {
                quickNavDropdown.classList.remove('show');
                quickNavBtn.classList.remove('active');
            }
        });
        
        quickNavDropdown.addEventListener('click', function(e) {
            e.stopPropagation();
        });
    }
    
    function generateQuickNavMenu() {
        var quickNavDropdown = asGetById('quickNavDropdown');
        if (!quickNavDropdown) return;
        
        quickNavDropdown.innerHTML = '';
        
        var sections = asQueryAll('.settings-section');
        var sectionNames = {
            'section-test': '测试页面',
            'section-experimental': '实验性功能',
            'section-account': '账户信息',
            'section-security': '安全设置',
            'section-privacy': '隐私设置',
            'section-achievements': '成就系统',
            'section-notifications': '通知设置',
            'section-devices': '设备管理',
            'section-advanced': '个性化',
            'section-enhanced-features': '增强功能',
            'section-account-management': '账户管理'
        };
        
        var normalSections = [];
        var experimentalSection = null;
        
        sections.forEach(function(section) {
            var sectionId = section.id;
            
            if (sectionId === 'section-experimental') {
                experimentalSection = section;
            } else {
                normalSections.push(section);
            }
        });
        
        var allSections = normalSections;
        if (experimentalSection) {
            allSections.push(experimentalSection);
        }
        
        allSections.forEach(function(section) {
            var sectionId = section.id;
            var sectionName = sectionNames[sectionId] || sectionId.replace('section-', '');
            
            var cards = section.querySelectorAll('.section-card');
            if (cards.length === 0) return;
            
            var sectionDiv = document.createElement('div');
            sectionDiv.className = 'quick-nav-section';
            
            var titleDiv = document.createElement('div');
            titleDiv.className = 'quick-nav-section-title';
            titleDiv.textContent = sectionName + ' (' + cards.length + ')';
            sectionDiv.appendChild(titleDiv);
            
            cards.forEach(function(card, cardIndex) {
                var cardHeader = card.querySelector('.card-header');
                if (!cardHeader) return;
                
                var cardTitle = cardHeader.querySelector('.card-title h3');
                var cardIcon = cardHeader.querySelector('.card-icon i');
                
                var cardName = cardTitle ? cardTitle.textContent : '卡片 ' + (cardIndex + 1);
                var iconClass = cardIcon ? cardIcon.className : 'fas fa-circle';
                
                var cardDiv = document.createElement('div');
                cardDiv.className = 'quick-nav-card';
                cardDiv.setAttribute('data-section-id', sectionId);
                cardDiv.setAttribute('data-card-index', cardIndex);
                
                var iconSpan = document.createElement('i');
                iconSpan.className = iconClass;
                cardDiv.appendChild(iconSpan);
                
                var nameSpan = document.createElement('span');
                nameSpan.textContent = cardName;
                cardDiv.appendChild(nameSpan);
                
                cardDiv.addEventListener('click', function() {
                    scrollToCard(sectionId, cardIndex);
                    asGetById('quickNavDropdown').classList.remove('show');
                    asGetById('quickNavBtn').classList.remove('active');
                });
                
                sectionDiv.appendChild(cardDiv);
            });
            
            quickNavDropdown.appendChild(sectionDiv);
        });
    }
    
    function scrollToCard(sectionId, cardIndex) {
        var section = asGetById(sectionId);
        if (!section) return;
        
        switchSection(sectionId.replace('section-', ''));
        
        setTimeout(function() {
            var cards = section.querySelectorAll('.section-card');
            if (cards[cardIndex]) {
                var settingsContent = asQuery('.settings-content');
                var card = cards[cardIndex];
                
                if (settingsContent) {
                    var cardTop = card.offsetTop;
                    var contentTop = settingsContent.offsetTop;
                    var scrollPosition = cardTop - contentTop - 20;
                    
                    settingsContent.scrollTo({
                        top: scrollPosition,
                        behavior: 'smooth'
                    });
                } else {
                    card.scrollIntoView({
                        behavior: 'smooth',
                        block: 'start'
                    });
                }
                
                card.style.border = '2px solid #d45d79';
                setTimeout(function() {
                    card.style.border = '';
                }, 1500);
            }
        }, 300);
    }
    
    function generateMobileNavMenu() {
        var mobileNavContent = asGetById('mobileNavContent');
        if (!mobileNavContent) return;
        
        mobileNavContent.innerHTML = '';
        
        var sections = asQueryAll('.settings-section');
        var sectionNames = {
            'section-test': '测试页面',
            'section-experimental': '实验性功能',
            'section-account': '账户信息',
            'section-security': '安全设置',
            'section-privacy': '隐私设置',
            'section-achievements': '成就系统',
            'section-notifications': '通知设置',
            'section-devices': '设备管理',
            'section-advanced': '个性化',
            'section-enhanced-features': '增强功能',
            'section-account-management': '账户管理'
        };
        
        var normalSections = [];
        var experimentalSection = null;
        
        sections.forEach(function(section) {
            var sectionId = section.id;
            
            if (sectionId === 'section-experimental') {
                experimentalSection = section;
            } else {
                normalSections.push(section);
            }
        });
        
        var allSections = normalSections;
        if (experimentalSection) {
            allSections.push(experimentalSection);
        }
        
        allSections.forEach(function(section) {
            var sectionId = section.id;
            var sectionName = sectionNames[sectionId] || sectionId.replace('section-', '');
            
            var cards = section.querySelectorAll('.section-card');
            if (cards.length === 0) return;
            
            var sectionDiv = document.createElement('div');
            sectionDiv.className = 'quick-nav-section';
            
            var titleDiv = document.createElement('div');
            titleDiv.className = 'quick-nav-section-title';
            titleDiv.textContent = sectionName + ' (' + cards.length + ')';
            sectionDiv.appendChild(titleDiv);
            
            cards.forEach(function(card, cardIndex) {
                var cardHeader = card.querySelector('.card-header');
                if (!cardHeader) return;
                
                var cardTitle = cardHeader.querySelector('.card-title h3');
                var cardIcon = cardHeader.querySelector('.card-icon i');
                
                var cardName = cardTitle ? cardTitle.textContent : '卡片 ' + (cardIndex + 1);
                var iconClass = cardIcon ? cardIcon.className : 'fas fa-circle';
                
                var cardDiv = document.createElement('div');
                cardDiv.className = 'quick-nav-card';
                cardDiv.setAttribute('data-section-id', sectionId);
                cardDiv.setAttribute('data-card-index', cardIndex);
                
                var iconSpan = document.createElement('i');
                iconSpan.className = iconClass;
                cardDiv.appendChild(iconSpan);
                
                var nameSpan = document.createElement('span');
                nameSpan.textContent = cardName;
                cardDiv.appendChild(nameSpan);
                
                cardDiv.addEventListener('click', function() {
                    scrollToCard(sectionId, cardIndex);
                    toggleMobileNav(false);
                });
                
                sectionDiv.appendChild(cardDiv);
            });
            
            mobileNavContent.appendChild(sectionDiv);
        });
    }
    
    function showExperimentalWarningModal() {
        var modal = asGetById('experimentalWarningModal');
        modal.style.display = 'flex';
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }
    
    function hideExperimentalWarningModal() {
        var modal = asGetById('experimentalWarningModal');
        modal.classList.remove('show');
        setTimeout(function() {
            modal.style.display = 'none';
        }, 300);
    }
    
    function showDisableExperimentalConfirmModal() {
        var modal = asGetById('disableExperimentalConfirmModal');
        if (modal) {
            modal.style.display = 'flex';
            setTimeout(function() {
                modal.classList.add('show');
            }, 10);
        }
    }
    
    function hideDisableExperimentalConfirmModal() {
        var modal = asGetById('disableExperimentalConfirmModal');
        if (modal) {
            modal.classList.remove('show');
            setTimeout(function() {
                modal.style.display = 'none';
            }, 300);
        }
    }
    
    function disableAllExperimentalFeatures() {
        localStorage.setItem('experimentalFeaturesDisabled', 'true');
        updateExperimentalFeaturesState();
    }
    
    function updateExperimentalFeaturesState() {
        var isDisabled = localStorage.getItem('experimentalFeaturesDisabled') === 'true';
        var hasRead = localStorage.getItem('experimentalWarningRead') === 'true';
        
        var featureItems = asQueryAll('#section-experimental .two-factor-item');
        featureItems.forEach(function(item) {
            if (isDisabled) {
                item.classList.add('experimental-feature-disabled');
            } else {
                item.classList.remove('experimental-feature-disabled');
            }
        });
        
        var emptyState = asGetById('experimentalEmptyState');
        if (emptyState) {
            if (featureItems.length === 0) {
                emptyState.style.display = 'flex';
            } else {
                emptyState.style.display = 'none';
            }
        }
        
        var disableBtn = asGetById('disableExperimentalBtn');
        if (disableBtn) {
            if (isDisabled) {
                disableBtn.innerHTML = '<i class="fas fa-redo"></i><span>重新启用实验性功能</span>';
                disableBtn.style.backgroundColor = '#4CAF50';
            } else {
                disableBtn.innerHTML = '<i class="fas fa-ban"></i><span>禁用实验性功能</span>';
                disableBtn.style.backgroundColor = '';
            }
        }
    }
    
    function switchSection(sectionId) {
        asQueryAll('.menu-item').forEach(function(item) {
            item.classList.remove('active');
            if (item.getAttribute('data-section') === sectionId) {
                item.classList.add('active');
            }
        });
        
        asQueryAll('.settings-section').forEach(function(section) {
            section.classList.remove('active');
        });
        
        var targetSection = asGetById('section-' + sectionId);
        if (targetSection) {
            targetSection.classList.add('active');
            

            
            var texts = AccountLangManager.getLanguageMap();
            var titles = {
                'account': { title: texts.accountInfo, desc: texts.accountInfoDesc },
                'security': { title: texts.password, desc: texts.passwordDesc },
                'privacy': { title: texts.visibility, desc: texts.visibilityDesc },
                'achievements': { title: texts.achievements, desc: texts.achievementsDesc },
                'notifications': { title: texts.notifications, desc: texts.notificationsDesc },
                'devices': { title: texts.devices, desc: texts.devicesDesc },
                'advanced': { title: texts.theme, desc: texts.themeDesc },
                'enhanced-features': { title: '增强功能', desc: '扩展界面功能和体验' },
                'account-management': { title: texts.data, desc: texts.dataDesc },
                'test': { title: texts.testPage || '测试页面', desc: texts.testPageDesc || '用于测试主题适配性、按钮风格统一度以及各种测试案例' },
                'experimental': { title: '实验性功能', desc: '探索并启用处于测试阶段的新功能' }
            };
            
            if (titles[sectionId]) {
                asGetById('settingsTitle').textContent = titles[sectionId].title;
                asGetById('settingsDesc').textContent = titles[sectionId].desc;
            }
            
            if (sectionId === 'achievements') {
                loadGameStats();
            }
            
            setTimeout(function() {
                SettingsManager.updateCardHeights();
            }, 50);

            if (typeof window.onAboutSettingsSectionChange === 'function') {
                try { window.onAboutSettingsSectionChange(sectionId); } catch (e) {}
            }
        }
    }
    
    function showEditModal(field) {
        var modal = asGetById('editModal');
        var title = asGetById('editModalTitle');
        var input = asGetById('editInput');
        
        if (field === 'username') {
            title.textContent = '修改用户名';
            input.value = asGetById('accountUsername').value;
            input.setAttribute('data-field', 'username');
        }
        
        modal.style.display = 'flex';
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }
    
    function hideEditModal() {
        var modal = asGetById('editModal');
        modal.classList.remove('show');
        setTimeout(function() {
            modal.style.display = 'none';
        }, 300);
    }
    
    function confirmEdit() {
        var input = asGetById('editInput');
        var field = input.getAttribute('data-field');
        var value = input.value.trim();
        
        if (!value) {
            showAlert('请输入有效值');
            return;
        }
        
        if (field === 'username') {
            if (value.length < 3) {
                showAlert('用户名至少3个字符');
                return;
            }
            
            var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
            var existingUser = users.find(function(user) {
                return user.username === value && user.username !== currentUser.username;
            });
            
            if (existingUser) {
                showAlert('用户名已存在');
                return;
            }
            
            var userIndex = users.findIndex(function(user) {
                return user.username === currentUser.username;
            });
            
            if (userIndex !== -1) {
                users[userIndex].username = value;
                localStorage.setItem('registeredUsers', JSON.stringify(users));
                
                currentUser.username = value;
                localStorage.setItem('currentUser', JSON.stringify(currentUser));
                
                asGetById('accountUsername').value = value;
                asGetById('sidebarUsername').textContent = value;
                
                showAlert('用户名修改成功');
            }
        }
        
        hideEditModal();
    }
    
    function showBindModal(type, title, placeholder) {
        var modal = asGetById('bindModal');
        var modalTitle = asGetById('bindModalTitle');
        var input = asGetById('bindInput');
        var icon = modal.querySelector('.alert-icon i');
        
        modalTitle.textContent = title;
        input.value = '';
        input.placeholder = placeholder;
        input.setAttribute('data-type', type);
        
        if (type === 'email') {
            icon.className = 'fas fa-envelope';
            input.type = 'email';
        } else if (type === 'phone') {
            icon.className = 'fas fa-mobile-alt';
            input.type = 'tel';
        }
        
        modal.style.display = 'flex';
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }
    
    function hideBindModal() {
        var modal = asGetById('bindModal');
        modal.classList.remove('show');
        setTimeout(function() {
            modal.style.display = 'none';
        }, 300);
    }
    
    function confirmBind() {
        var input = asGetById('bindInput');
        var type = input.getAttribute('data-type');
        var value = input.value.trim();
        
        if (!value) {
            showAlert('请输入有效值');
            return;
        }
        
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });
        
        if (userIndex === -1) {
            return;
        }
        
        if (type === 'email') {
            if (!validateEmail(value)) {
                showAlert('邮箱格式不正确');
                return;
            }
            
            users[userIndex].email = value;
            localStorage.setItem('registeredUsers', JSON.stringify(users));
            
            applyContactUI('email', value);
            
            showAlert('邮箱绑定成功');
        } else if (type === 'phone') {
            if (!validatePhone(value)) {
                showAlert('手机号格式不正确');
                return;
            }
            
            users[userIndex].phone = value;
            localStorage.setItem('registeredUsers', JSON.stringify(users));
            
            applyContactUI('phone', value);
            
            showAlert('手机号绑定成功');
        }
        
        hideBindModal();
    }
    
    function unbindContact(type) {
        showUnbindConfirmModal(type);
    }

    // 修改 / 绑定邮箱、手机号：统一走「密码验证 → 验证码验证 → 设置新值」流程
    function startContactChange(type) {
        if (!window.PreAccountForm) {
            showAlert('账户模块尚未就绪，请稍后重试');
            return;
        }
        window.PreAccountForm.changeContact(type, function(value) {
            applyContactUI(type, value);
        });
    }

    // 同步联系方式相关的输入框、按钮与验证状态
    function applyContactUI(type, value) {
        var input = asGetById(type === 'email' ? 'accountEmail' : 'accountPhone');
        var textEl = asGetById(type === 'email' ? 'bindEmailBtnText' : 'bindPhoneBtnText');
        var statusEl = asGetById(type === 'email' ? 'emailVerificationStatus' : 'phoneVerificationStatus');
        var changeBtn = asGetById(type === 'email' ? 'changeEmailBtn' : 'changePhoneBtn');
        if (input) input.value = value || '';
        if (textEl) textEl.textContent = value ? '解绑' : '绑定';
        if (statusEl) statusEl.style.display = value ? 'flex' : 'none';
        if (changeBtn) changeBtn.style.display = value ? '' : 'none';
    }
    
    function showUnbindConfirmModal(type) {
        var modal = asGetById('unbindConfirmModal');
        
        fetchUnbindCaptcha();
        asGetById('unbindCaptchaInput').value = '';
        modal.dataset.unbindType = type;
        
        modal.style.display = 'flex';
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }
    
    var isUnbindCaptchaLoading = false;
    var unbindCaptchaRetryCount = 0;
    var unbindCaptchaCode = '';
    
    function fetchUnbindCaptcha(event) {
        if (event) {
            event.stopPropagation();
            event.preventDefault();
        }
        if (isUnbindCaptchaLoading) return;
        
        var isOfflineMode = localStorage.getItem('offlineMode') === 'true';
        
        if (isOfflineMode) {
            generateLocalUnbindCaptcha();
        } else {
            fetchRemoteUnbindCaptcha();
        }
    }
    
    function generateLocalUnbindCaptcha() {
        var captchaEl = asGetById('unbindCaptchaImage');
        isUnbindCaptchaLoading = true;
        captchaEl.innerHTML = '<span class="captcha-text" style="pointer-events: none;">加载中...</span>';
        
        var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        var code = '';
        for (var i = 0; i < 4; i++) {
            code += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        
        var colors = ['#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4', '#ffeaa7', '#dfe6e9', '#fd79a8', '#a29bfe'];
        
        var fontSize = 20 + Math.floor(Math.random() * 8);
        var rotateDeg = (Math.random() - 0.5) * 10;
        
        var captchaHtml = '';
        for (var i = 0; i < code.length; i++) {
            var charRotate = (Math.random() - 0.5) * 15;
            var charColor = colors[Math.floor(Math.random() * colors.length)];
            captchaHtml += '<span style="display: inline-block; transform: rotate(' + charRotate + 'deg); color: ' + charColor + '; font-size: ' + fontSize + 'px; font-weight: bold; margin: 0 2px; font-family: Arial, sans-serif;">' + code[i] + '</span>';
        }
        
        setTimeout(function() {
            captchaEl.innerHTML = '<div style="display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; letter-spacing: 5px; transform: rotate(' + rotateDeg + 'deg);">' + captchaHtml + '</div>';
            captchaEl.addEventListener('click', function(e) {
                fetchUnbindCaptcha(e);
            });
            unbindCaptchaCode = code;
            isUnbindCaptchaLoading = false;
        }, 100);
    }
    
    function fetchRemoteUnbindCaptcha() {
        if (!navigator.onLine) {
            var captchaEl = asGetById('unbindCaptchaImage');
            captchaEl.innerHTML = '<span class="captcha-text" style="pointer-events: none; color: #ff6b6b;">无网络连接</span>';
            captchaEl.addEventListener('click', function(e) {
                fetchUnbindCaptcha(e);
            });
            unbindCaptchaCode = '';
            return;
        }
        
        if (unbindCaptchaRetryCount >= 3) {
            console.error('验证码获取失败次数过多，已停止重试');
            var captchaEl = asGetById('unbindCaptchaImage');
            captchaEl.innerHTML = '<span class="captcha-text" style="pointer-events: none;">获取失败<br>点击刷新</span>';
            captchaEl.addEventListener('click', function(e) {
                fetchUnbindCaptcha(e);
            });
            return;
        }
        
        var captchaEl = asGetById('unbindCaptchaImage');
        isUnbindCaptchaLoading = true;
        unbindCaptchaRetryCount++;
        captchaEl.innerHTML = '<span class="captcha-text" style="pointer-events: none;">加载中...</span>';
        
        var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        var code = '';
        for (var i = 0; i < 4; i++) {
            code += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        
        var timestamp = Date.now();
        var colors = ['#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4', '#ffeaa7', '#dfe6e9', '#fd79a8', '#a29bfe'];
        var randomColor = colors[Math.floor(Math.random() * colors.length)];
        var imageUrl = 'https://dummyimage.com/120x45/' + randomColor.substring(1) + '/ffffff&text=' + code + '&t=' + timestamp;
        
        var img = new Image();
        img.onload = function() {
            captchaEl.innerHTML = '<img src="' + imageUrl + '" alt="验证码" style="width: 100%; height: 100%; object-fit: contain; pointer-events: none;">';
            captchaEl.addEventListener('click', function(e) {
                fetchUnbindCaptcha(e);
            });
            unbindCaptchaCode = code;
            isUnbindCaptchaLoading = false;
            unbindCaptchaRetryCount = 0;
        };
        img.onerror = function() {
            console.error('验证码图片加载失败，切换到本地生成');
            generateLocalUnbindCaptcha();
        };
        img.src = imageUrl;
    }
    
    function hideUnbindConfirmModal() {
        var modal = asGetById('unbindConfirmModal');
        modal.classList.remove('show');
        setTimeout(function() {
            modal.style.display = 'none';
        }, 300);
    }
    
    // GPU加速确认模态框
    function showGpuAccelerationConfirmModal() {
        var modal = asGetById('gpuAccelerationModal');
        modal.style.display = 'flex';
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }
    
    function hideGpuAccelerationConfirmModal() {
        var modal = asGetById('gpuAccelerationModal');
        modal.classList.remove('show');
        setTimeout(function() {
            modal.style.display = 'none';
        }, 300);
    }
    
function bindGpuAccelerationEvents() {
    // GPU加速确认按钮事件
    asGetById('gpuAccelerationCancel').addEventListener('click', function() {
        hideGpuAccelerationConfirmModal();
        asGetById('gpuAcceleration').checked = false;
    });
    
    asGetById('gpuAccelerationConfirm').addEventListener('click', function() {
        hideGpuAccelerationConfirmModal();
        saveSetting('gpuAcceleration', true);
    });
    
    // 点击模态框外部关闭
    asGetById('gpuAccelerationModal').addEventListener('click', function(e) {
        if (e.target === this) {
            hideGpuAccelerationConfirmModal();
            asGetById('gpuAcceleration').checked = false;
        }
    });
    
}
    function confirmUnbind() {
        var modal = asGetById('unbindConfirmModal');
        var type = modal.dataset.unbindType;
        var inputCode = asGetById('unbindCaptchaInput').value.toUpperCase();
        
        if (!inputCode) {
            showAlert('请输入验证码');
            return;
        }
        
        if (inputCode !== unbindCaptchaCode) {
            showAlert('验证码错误，请重新输入');
            fetchUnbindCaptcha();
            return;
        }
        
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });
        
        if (userIndex === -1) {
            return;
        }
        
        if (type === 'email') {
            delete users[userIndex].email;
            localStorage.setItem('registeredUsers', JSON.stringify(users));
            
            applyContactUI('email', '');
            
            showAlert('邮箱解绑成功');
        } else if (type === 'phone') {
            delete users[userIndex].phone;
            localStorage.setItem('registeredUsers', JSON.stringify(users));
            
            applyContactUI('phone', '');
            
            showAlert('手机号解绑成功');
        }
        
        hideUnbindConfirmModal();
    }
    
    function validateEmail(email) {
        var re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return re.test(email);
    }
    
    function validatePhone(phone) {
        var re = /^1[3-9]\d{9}$/;
        return re.test(phone);
    }
    
    function verifyPassword() {
        var currentPassword = asGetById('currentPassword').value;
        
        if (!currentPassword) {
            showAlert('请输入当前密码');
            return;
        }
        
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });
        
        if (userIndex === -1) {
            showAlert('用户不存在');
            return;
        }
        
        if (users[userIndex].password !== currentPassword) {
            showAlert('当前密码错误');
            return;
        }
        
        // 验证通过，显示设置新密码模态框
        showSetNewPasswordModal();
    }
    
    function showSetNewPasswordModal() {
        var modal = asGetById('setNewPasswordModal');
        var newPasswordInput = asGetById('newPassword');
        var confirmNewPasswordInput = asGetById('confirmNewPassword');
        
        // 清空输入框
        newPasswordInput.value = '';
        confirmNewPasswordInput.value = '';
        
        // 显示模态框
        modal.style.display = 'flex';
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }
    
    function hideSetNewPasswordModal() {
        var modal = asGetById('setNewPasswordModal');
        modal.classList.remove('show');
        setTimeout(function() {
            modal.style.display = 'none';
        }, 300);
    }
    
    function updatePassword() {
        var newPassword = asGetById('newPassword').value;
        var confirmNewPassword = asGetById('confirmNewPassword').value;
        
        if (!newPassword) {
            showAlert('请输入新密码');
            return;
        }
        
        if (newPassword.length < 6) {
            showAlert('新密码至少6个字符');
            return;
        }
        
        if (newPassword !== confirmNewPassword) {
            showAlert('两次输入的密码不一致');
            return;
        }
        
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });
        
        if (userIndex === -1) {
            showAlert('用户不存在');
            return;
        }
        
        // 更新密码
        users[userIndex].password = newPassword;
        localStorage.setItem('registeredUsers', JSON.stringify(users));
        
        // 清空输入框
        asGetById('currentPassword').value = '';
        asGetById('newPassword').value = '';
        asGetById('confirmNewPassword').value = '';
        
        // 隐藏模态框
        hideSetNewPasswordModal();
        
        // 显示成功提示
        showAlert('密码修改成功');
    }
    
    // 显示密码验证模态框
    function showPasswordVerificationModal(action) {
        var modal = asGetById('passwordVerificationModal');
        var passwordInput = asGetById('verificationPassword');
        
        // 清空输入框
        passwordInput.value = '';
        
        // 存储要执行的操作
        window.verificationAction = action;
        
        // 显示模态框
        modal.style.display = 'flex';
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }
    
    // 隐藏密码验证模态框
    function hidePasswordVerificationModal() {
        var modal = asGetById('passwordVerificationModal');
        modal.classList.remove('show');
        setTimeout(function() {
            modal.style.display = 'none';
        }, 300);
        
        // 重置两步验证复选框状态
        resetTwoFactorCheckbox();
    }
    
    // 重置两步验证复选框状态（按用户隔离）
    function resetTwoFactorCheckbox() {
        var twoFactorEnabled = currentUser.twoFactorAuth && currentUser.twoFactorAuth.enabled;
        asGetById('twoFactorAuth').checked = twoFactorEnabled;
    }
    
    // 验证密码并执行相应操作
    function verifyPasswordForAction() {
        var password = asGetById('verificationPassword').value;
        
        if (!password) {
            showAlert('请输入密码');
            resetTwoFactorCheckbox();
            return;
        }
        
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });
        
        if (userIndex === -1) {
            showAlert('用户不存在');
            resetTwoFactorCheckbox();
            return;
        }
        
        if (users[userIndex].password !== password) {
            showAlert('密码错误');
            resetTwoFactorCheckbox();
            return;
        }
        
        // 隐藏密码验证模态框
        hidePasswordVerificationModal();
        
        // 执行相应操作
        if (window.verificationAction === 'twoFactorAuth') {
            showTwoFactorAuthModal();
        }
    }
    
    // 显示两步验证设置模态框
    function showTwoFactorAuthModal() {
        var modal = asGetById('twoFactorAuthModal');
        
        // 清空输入框
        asGetById('twoFactorPin').value = '';
        asGetById('confirmTwoFactorPin').value = '';
        asGetById('securityQuestion1').value = '';
        asGetById('securityAnswer1').value = '';
        asGetById('securityQuestion2').value = '';
        asGetById('securityAnswer2').value = '';
        asGetById('securityQuestion3').value = '';
        asGetById('securityAnswer3').value = '';
        
        // 重置所有下拉菜单的选项
        resetSecurityQuestionOptions();
        
        // 添加事件监听器
        addSecurityQuestionEventListeners();
        
        // 添加PIN码输入限制
        addPinInputRestrictions();
        
        // 显示模态框
        modal.style.display = 'flex';
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }
    
    // 重置安全问题下拉菜单的选项
    function resetSecurityQuestionOptions() {
        var allQuestions = [
            "您的宠物名字叫什么",
            "您的小学老师叫什么",
            "您的初中老师叫什么",
            "您的高中老师叫什么",
            "您的出生地在哪",
            "您小时候的昵称是什么",
            "您的父亲名字叫什么",
            "您的母亲名字叫什么",
            "您的第一个学校叫什么"
        ];
        
        var selectElements = [
            asGetById('securityQuestion1'),
            asGetById('securityQuestion2'),
            asGetById('securityQuestion3')
        ];
        
        selectElements.forEach(function(select) {
            // 清空现有选项
            select.innerHTML = '<option value="">请选择安全问题</option>';
            
            // 添加所有选项
            allQuestions.forEach(function(question) {
                var option = document.createElement('option');
                option.value = question;
                option.textContent = question;
                select.appendChild(option);
            });
        });
    }
    
    // 添加安全问题下拉菜单的事件监听器
    function addSecurityQuestionEventListeners() {
        var selectElements = [
            asGetById('securityQuestion1'),
            asGetById('securityQuestion2'),
            asGetById('securityQuestion3')
        ];
        
        selectElements.forEach(function(select) {
            select.addEventListener('change', function() {
                updateSecurityQuestionOptions();
            });
        });
    }
    
    // 更新安全问题下拉菜单的选项
    function updateSecurityQuestionOptions() {
        var selectedQuestions = [];
        
        // 收集已选择的问题
        var selectElements = [
            asGetById('securityQuestion1'),
            asGetById('securityQuestion2'),
            asGetById('securityQuestion3')
        ];
        
        selectElements.forEach(function(select) {
            if (select.value) {
                selectedQuestions.push(select.value);
            }
        });
        
        // 更新每个下拉菜单的选项
        selectElements.forEach(function(select) {
            var currentValue = select.value;
            
            // 保存当前选项
            var savedValue = select.value;
            
            // 清空现有选项
            select.innerHTML = '<option value="">请选择安全问题</option>';
            
            // 添加所有选项，禁用已选择的选项
            var allQuestions = [
                "您的宠物名字叫什么",
                "您的小学老师叫什么",
                "您的初中老师叫什么",
                "您的高中老师叫什么",
                "您的出生地在哪",
                "您小时候的昵称是什么",
                "您的父亲名字叫什么",
                "您的母亲名字叫什么",
                "您的第一个学校叫什么"
            ];
            
            allQuestions.forEach(function(question) {
                var option = document.createElement('option');
                option.value = question;
                option.textContent = question;
                
                // 如果问题已经被其他下拉菜单选择，则禁用
                if (selectedQuestions.includes(question) && question !== currentValue) {
                    option.disabled = true;
                }
                
                select.appendChild(option);
            });
            
            // 恢复当前选项
            select.value = savedValue;
        });
    }
    
    // 隐藏两步验证设置模态框
    function hideTwoFactorAuthModal() {
        var modal = asGetById('twoFactorAuthModal');
        modal.classList.remove('show');
        setTimeout(function() {
            modal.style.display = 'none';
        }, 300);
    }
    
    // 设置两步验证
    function setupTwoFactorAuth() {
        var pin = asGetById('twoFactorPin').value;
        var confirmPin = asGetById('confirmTwoFactorPin').value;
        var question1 = asGetById('securityQuestion1').value;
        var answer1 = asGetById('securityAnswer1').value;
        var question2 = asGetById('securityQuestion2').value;
        var answer2 = asGetById('securityAnswer2').value;
        var question3 = asGetById('securityQuestion3').value;
        var answer3 = asGetById('securityAnswer3').value;
        
        if (!pin) {
            showAlert('请输入PIN码');
            return;
        }
        
        if (pin.length < 6) {
            showAlert('PIN码至少6位');
            return;
        }
        
        if (pin !== confirmPin) {
            showAlert('两次输入的PIN码不一致');
            return;
        }
        
        if (!question1 || !answer1 || !question2 || !answer2 || !question3 || !answer3) {
            showAlert('请选择所有安全问题并填写答案');
            return;
        }
        
        // 保存两步验证信息到用户对象
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(u) {
            return u.username === currentUser.username;
        });
        
        if (userIndex !== -1) {
            users[userIndex].twoFactorAuth = {
                enabled: true,
                pin: pin,
                securityQuestions: {
                    question1: question1,
                    answer1: answer1,
                    question2: question2,
                    answer2: answer2,
                    question3: question3,
                    answer3: answer3
                }
            };
            localStorage.setItem('registeredUsers', JSON.stringify(users));
            
            // 更新当前用户对象
            currentUser.twoFactorAuth = users[userIndex].twoFactorAuth;
            localStorage.setItem('currentUser', JSON.stringify(currentUser));
        }
        
        // 隐藏模态框
        hideTwoFactorAuthModal();
        
        // 设置复选框为选中状态
        asGetById('twoFactorAuth').checked = true;
        
        // 显示两步验证操作按钮
        asGetById('twoFactorActions').style.display = 'block';
        
        // 显示成功提示
        showAlert('两步验证已启用');
    }
    
    // 显示更改PIN码模态框
    function showChangeTwoFactorPinModal() {
        var modal = asGetById('changeTwoFactorPinModal');
        
        // 清空输入框
        asGetById('currentTwoFactorPin').value = '';
        asGetById('newTwoFactorPin').value = '';
        asGetById('confirmNewTwoFactorPin').value = '';
        
        // 添加PIN码输入限制
        addChangePinInputRestrictions();
        
        // 显示模态框
        modal.style.display = 'flex';
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }
    
    // 隐藏更改PIN码模态框
    function hideChangeTwoFactorPinModal() {
        var modal = asGetById('changeTwoFactorPinModal');
        modal.classList.remove('show');
        setTimeout(function() {
            modal.style.display = 'none';
        }, 300);
    }
    
    // 更改PIN码
    function changeTwoFactorPin() {
        var currentPin = asGetById('currentTwoFactorPin').value;
        var newPin = asGetById('newTwoFactorPin').value;
        var confirmNewPin = asGetById('confirmNewTwoFactorPin').value;
        
        if (!currentPin) {
            showAlert('请输入当前PIN码');
            return;
        }
        
        if (!newPin) {
            showAlert('请输入新PIN码');
            return;
        }
        
        if (newPin.length < 6) {
            showAlert('新PIN码至少6位');
            return;
        }
        
        if (newPin !== confirmNewPin) {
            showAlert('两次输入的新PIN码不一致');
            return;
        }
        
        // 验证当前PIN码（按用户隔离）
        var storedPin = currentUser.twoFactorAuth && currentUser.twoFactorAuth.pin;
        if (storedPin !== currentPin) {
            showAlert('当前PIN码错误');
            return;
        }
        
        // 更新PIN码（按用户隔离）
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(u) {
            return u.username === currentUser.username;
        });
        
        if (userIndex !== -1) {
            users[userIndex].twoFactorAuth.pin = newPin;
            localStorage.setItem('registeredUsers', JSON.stringify(users));
            
            // 更新当前用户对象
            currentUser.twoFactorAuth.pin = newPin;
            localStorage.setItem('currentUser', JSON.stringify(currentUser));
        }
        
        // 隐藏模态框
        hideChangeTwoFactorPinModal();
        
        // 显示成功提示
        showAlert('PIN码已更改');
    }
    
    // 显示更新安全问题模态框
    function showUpdateSecurityQuestionsModal() {
        var modal = asGetById('updateSecurityQuestionsModal');
        
        // 清空输入框
        asGetById('updateSecurityQuestion1').value = '';
        asGetById('updateSecurityAnswer1').value = '';
        asGetById('updateSecurityQuestion2').value = '';
        asGetById('updateSecurityAnswer2').value = '';
        asGetById('updateSecurityQuestion3').value = '';
        asGetById('updateSecurityAnswer3').value = '';
        
        // 重置所有下拉菜单的选项
        resetUpdateSecurityQuestionOptions();
        
        // 添加事件监听器
        addUpdateSecurityQuestionEventListeners();
        
        // 显示模态框
        modal.style.display = 'flex';
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }
    
    // 隐藏更新安全问题模态框
    function hideUpdateSecurityQuestionsModal() {
        var modal = asGetById('updateSecurityQuestionsModal');
        modal.classList.remove('show');
        setTimeout(function() {
            modal.style.display = 'none';
        }, 300);
    }
    
    // 重置更新安全问题下拉菜单的选项
    function resetUpdateSecurityQuestionOptions() {
        var allQuestions = [
            "您的宠物名字叫什么",
            "您的小学老师叫什么",
            "您的初中老师叫什么",
            "您的高中老师叫什么",
            "您的出生地在哪",
            "您小时候的昵称是什么",
            "您的父亲名字叫什么",
            "您的母亲名字叫什么",
            "您的第一个学校叫什么"
        ];
        
        var selectElements = [
            asGetById('updateSecurityQuestion1'),
            asGetById('updateSecurityQuestion2'),
            asGetById('updateSecurityQuestion3')
        ];
        
        selectElements.forEach(function(select) {
            // 清空现有选项
            select.innerHTML = '<option value="">请选择安全问题</option>';
            
            // 添加所有选项
            allQuestions.forEach(function(question) {
                var option = document.createElement('option');
                option.value = question;
                option.textContent = question;
                select.appendChild(option);
            });
        });
    }
    
    // 添加更新安全问题下拉菜单的事件监听器
    function addUpdateSecurityQuestionEventListeners() {
        var selectElements = [
            asGetById('updateSecurityQuestion1'),
            asGetById('updateSecurityQuestion2'),
            asGetById('updateSecurityQuestion3')
        ];
        
        selectElements.forEach(function(select) {
            select.addEventListener('change', function() {
                updateUpdateSecurityQuestionOptions();
            });
        });
    }
    
    // 更新更新安全问题下拉菜单的选项
    function updateUpdateSecurityQuestionOptions() {
        var selectedQuestions = [];
        
        // 收集已选择的问题
        var selectElements = [
            asGetById('updateSecurityQuestion1'),
            asGetById('updateSecurityQuestion2'),
            asGetById('updateSecurityQuestion3')
        ];
        
        selectElements.forEach(function(select) {
            if (select.value) {
                selectedQuestions.push(select.value);
            }
        });
        
        // 更新每个下拉菜单的选项
        selectElements.forEach(function(select) {
            var currentValue = select.value;
            
            // 保存当前选项
            var savedValue = select.value;
            
            // 清空现有选项
            select.innerHTML = '<option value="">请选择安全问题</option>';
            
            // 添加所有选项，禁用已选择的选项
            var allQuestions = [
                "您的宠物名字叫什么",
                "您的小学老师叫什么",
                "您的初中老师叫什么",
                "您的高中老师叫什么",
                "您的出生地在哪",
                "您小时候的昵称是什么",
                "您的父亲名字叫什么",
                "您的母亲名字叫什么",
                "您的第一个学校叫什么"
            ];
            
            allQuestions.forEach(function(question) {
                var option = document.createElement('option');
                option.value = question;
                option.textContent = question;
                
                // 如果问题已经被其他下拉菜单选择，则禁用
                if (selectedQuestions.includes(question) && question !== currentValue) {
                    option.disabled = true;
                }
                
                select.appendChild(option);
            });
            
            // 恢复当前选项
            select.value = savedValue;
        });
    }
    
    // 更新安全问题
    function updateSecurityQuestions() {
        var question1 = asGetById('updateSecurityQuestion1').value;
        var answer1 = asGetById('updateSecurityAnswer1').value;
        var question2 = asGetById('updateSecurityQuestion2').value;
        var answer2 = asGetById('updateSecurityAnswer2').value;
        var question3 = asGetById('updateSecurityQuestion3').value;
        var answer3 = asGetById('updateSecurityAnswer3').value;
        
        if (!question1 || !answer1 || !question2 || !answer2 || !question3 || !answer3) {
            showAlert('请选择所有安全问题并填写答案');
            return;
        }
        
        // 保存安全问题
        var securityQuestions = {
            question1: question1,
            answer1: answer1,
            question2: question2,
            answer2: answer2,
            question3: question3,
            answer3: answer3
        };
        localStorage.setItem('securityQuestions', JSON.stringify(securityQuestions));
        
        // 隐藏模态框
        hideUpdateSecurityQuestionsModal();
        
        // 显示成功提示
        showAlert('安全问题已更新');
    }
    
    // 显示验证PIN码模态框
    function showVerifyTwoFactorPinModal(action) {
        var modal = asGetById('verifyTwoFactorPinModal');
        
        // 清空输入框
        asGetById('verifyTwoFactorPin').value = '';
        
        // 存储要执行的操作
        window.verifyAction = action;
        
        // 显示模态框
        modal.style.display = 'flex';
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }
    
    // 隐藏验证PIN码模态框
    function hideVerifyTwoFactorPinModal() {
        var modal = asGetById('verifyTwoFactorPinModal');
        modal.classList.remove('show');
        setTimeout(function() {
            modal.style.display = 'none';
        }, 300);
    }
    
    // 验证PIN码（按用户隔离）
    function verifyTwoFactorPin() {
        var pin = asGetById('verifyTwoFactorPin').value;
        
        if (!pin) {
            showAlert('请输入PIN码');
            return;
        }
        
        // 验证PIN码（按用户隔离）
        var storedPin = currentUser.twoFactorAuth && currentUser.twoFactorAuth.pin;
        if (storedPin !== pin) {
            showAlert('PIN码错误');
            return;
        }
        
        // 隐藏验证PIN码模态框
        hideVerifyTwoFactorPinModal();
        
        // 执行相应操作
        if (window.verifyAction === 'changePin') {
            showChangeTwoFactorPinModal();
        } else if (window.verifyAction === 'updateSecurityQuestions') {
            showUpdateSecurityQuestionsModal();
        } else if (window.verifyAction === 'disableTwoFactorAuth') {
            // 禁用两步验证（按用户隔离）
            var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
            var userIndex = users.findIndex(function(u) {
                return u.username === currentUser.username;
            });
            
            if (userIndex !== -1) {
                delete users[userIndex].twoFactorAuth;
                localStorage.setItem('registeredUsers', JSON.stringify(users));
                
                // 更新当前用户对象
                delete currentUser.twoFactorAuth;
                localStorage.setItem('currentUser', JSON.stringify(currentUser));
            }
            
            asGetById('twoFactorAuth').checked = false;
            asGetById('twoFactorActions').style.display = 'none';
            showAlert('两步验证已禁用');
        }
    }
    
    // 添加PIN码输入限制
    function addPinInputRestrictions() {
        var twoFactorPin = asGetById('twoFactorPin');
        var confirmTwoFactorPin = asGetById('confirmTwoFactorPin');
        var useEnglishAndChars = asGetById('useEnglishAndChars');
        
        // 输入限制函数
        function restrictInput(input) {
            input.addEventListener('input', function() {
                if (!useEnglishAndChars.checked) {
                    // 只允许数字
                    this.value = this.value.replace(/[^0-9]/g, '');
                }
            });
        }
        
        // 为输入框添加限制
        restrictInput(twoFactorPin);
        restrictInput(confirmTwoFactorPin);
    }
    
    // 添加更改PIN码输入限制
    function addChangePinInputRestrictions() {
        var newTwoFactorPin = asGetById('newTwoFactorPin');
        var confirmNewTwoFactorPin = asGetById('confirmNewTwoFactorPin');
        var useEnglishAndCharsChange = asGetById('useEnglishAndCharsChange');
        
        // 输入限制函数
        function restrictInput(input) {
            input.addEventListener('input', function() {
                if (!useEnglishAndCharsChange.checked) {
                    // 只允许数字
                    this.value = this.value.replace(/[^0-9]/g, '');
                }
            });
        }
        
        // 为输入框添加限制
        restrictInput(newTwoFactorPin);
        restrictInput(confirmNewTwoFactorPin);
    }
    
    function updateAvatar(avatar) {
        asQueryAll('.avatar-option').forEach(function(option) {
            option.classList.remove('selected');
            if (option.getAttribute('data-avatar') === avatar) {
                option.classList.add('selected');
            }
        });
        
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var user = users.find(function(u) {
            return u.username === currentUser.username;
        });
        
        var userProfile = user && user.userProfile ? user.userProfile : {};
        var customAvatarOption = asGetById('customAvatarOption');
        
        // 检查是否是自定义头像
        if (avatar && avatar.startsWith('custom_')) {
            // 从自定义头像数组中找到对应的头像
            if (userProfile.customAvatars) {
                var foundAvatar = userProfile.customAvatars.find(function(avatarItem) {
                    return avatarItem.id === avatar;
                });
                
                if (foundAvatar && customAvatarOption) {
                    customAvatarOption.classList.add('selected');
                    customAvatarOption.style.backgroundImage = 'url(' + foundAvatar.image + ')';
                    customAvatarOption.style.backgroundSize = 'cover';
                    customAvatarOption.style.backgroundPosition = 'center';
                    customAvatarOption.innerHTML = '';
                } else if (customAvatarOption) {
                    // 如果找不到对应的自定义头像，显示默认上传按钮
                    customAvatarOption.classList.remove('selected');
                    customAvatarOption.style.backgroundImage = '';
                    customAvatarOption.style.backgroundSize = '';
                    customAvatarOption.style.backgroundPosition = '';
                    customAvatarOption.innerHTML = '<i class="fas fa-upload"></i>';
                }
            } else if (customAvatarOption) {
                // 如果没有自定义头像数组，显示默认上传按钮
                customAvatarOption.classList.remove('selected');
                customAvatarOption.style.backgroundImage = '';
                customAvatarOption.style.backgroundSize = '';
                customAvatarOption.style.backgroundPosition = '';
                customAvatarOption.innerHTML = '<i class="fas fa-upload"></i>';
            }
        } else if (customAvatarOption) {
            // 不是自定义头像，显示默认上传按钮
            customAvatarOption.classList.remove('selected');
            customAvatarOption.style.backgroundImage = '';
            customAvatarOption.style.backgroundSize = '';
            customAvatarOption.style.backgroundPosition = '';
            customAvatarOption.innerHTML = '<i class="fas fa-upload"></i>';
        }
    }
    
    function saveAvatar(avatar) {
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });
        
        if (userIndex !== -1) {
            if (!users[userIndex].userProfile) {
                users[userIndex].userProfile = {};
            }
            users[userIndex].userProfile.avatar = avatar;
            localStorage.setItem('registeredUsers', JSON.stringify(users));
            
            // 更新左上角头像
            updateSidebarAvatar(users[userIndex]);
            
            // 同步头像到其他页面
            syncAvatarToAllPages(users[userIndex]);
            
            // 更新index.html中的用户名片头像（如果存在）
            if (typeof updateUserCardAvatarDisplay === 'function') {
                updateUserCardAvatarDisplay(avatar);
            }
            // 更新右上角个人卡片头像
            if (typeof syncMinimalistUserInfo === 'function') {
                syncMinimalistUserInfo();
            }
        }
    }
    
    function syncAvatarToAllPages(user) {
        // 保存头像信息到 localStorage，供其他页面使用
        if (user && user.userProfile) {
            var avatarType = user.userProfile.avatar || 'user';
            var customAvatar = null;
            
            // 检查是否是自定义头像
            if (avatarType.startsWith('custom_')) {
                // 从自定义头像数组中找到对应的头像
                if (user.userProfile.customAvatars) {
                    var foundAvatar = user.userProfile.customAvatars.find(function(avatar) {
                        return avatar.id === avatarType;
                    });
                    
                    if (foundAvatar) {
                        customAvatar = foundAvatar.image;
                    }
                }
            }
            
            var avatarInfo = {
                avatar: avatarType,
                customAvatar: customAvatar
            };
            localStorage.setItem('currentUserAvatar', JSON.stringify(avatarInfo));
        }
    }
    
    function updateSidebarAvatar(user) {
        var sidebarAvatar = asQuery('.sidebar-avatar');
        if (sidebarAvatar) {
            if (user.userProfile && user.userProfile.avatar) {
                var avatarType = user.userProfile.avatar;
                
                // 检查是否是自定义头像
                if (avatarType.startsWith('custom_')) {
                    // 从自定义头像数组中找到对应的头像
                    if (user.userProfile.customAvatars) {
                        var customAvatar = user.userProfile.customAvatars.find(function(avatar) {
                            return avatar.id === avatarType;
                        });
                        
                        if (customAvatar) {
                            // 显示自定义头像
                            sidebarAvatar.innerHTML = '<div class="sidebar-uid" id="sidebarUid">UID: ' + (user.userId || '---') + '</div>';
                            sidebarAvatar.style.backgroundImage = 'url(' + customAvatar.image + ')';
                            sidebarAvatar.style.backgroundSize = 'cover';
                            sidebarAvatar.style.backgroundPosition = 'center';
                            sidebarAvatar.style.color = 'transparent';
                            return;
                        }
                    }
                }
                
                // 显示默认头像
                sidebarAvatar.innerHTML = '<i class="fas fa-' + avatarType + '"></i><div class="sidebar-uid" id="sidebarUid">UID: ' + (user.userId || '---') + '</div>';
                sidebarAvatar.style.backgroundImage = '';
                sidebarAvatar.style.color = '';
            } else {
                // 显示默认头像
                sidebarAvatar.innerHTML = '<i class="fas fa-user"></i><div class="sidebar-uid" id="sidebarUid">UID: ' + (user.userId || '---') + '</div>';
                sidebarAvatar.style.backgroundImage = '';
                sidebarAvatar.style.color = '';
            }
        }
    }
    
    // IndexedDB初始化
    function initIndexedDB() {
        return new Promise(function(resolve, reject) {
            var request = indexedDB.open('backgroundStorage', 1);
            
            request.onerror = function(event) {
                console.error('IndexedDB打开失败:', event.target.error);
                reject('IndexedDB打开失败');
            };
            
            request.onsuccess = function(event) {
                resolve(event.target.result);
            };
            
            request.onupgradeneeded = function(event) {
                var db = event.target.result;
                if (!db.objectStoreNames.contains('backgrounds')) {
                    db.createObjectStore('backgrounds', { keyPath: 'id' });
                }
            };
        });
    }
    
    function storeBackgroundInIndexedDB(imageData, userId) {
        return new Promise(function(resolve, reject) {
            var timeoutId = setTimeout(function() {
                console.warn('IndexedDB存储超时');
                reject('存储超时');
            }, 30000);
            
            initIndexedDB().then(function(db) {
                try {
                    var transaction = db.transaction(['backgrounds'], 'readwrite');
                    var store = transaction.objectStore('backgrounds');
                    
                    var backgroundItem = {
                        id: 'background_' + userId,
                        image: imageData,
                        timestamp: new Date().toISOString()
                    };
                    
                    var request = store.put(backgroundItem);
                    
                    request.onsuccess = function() {
                        clearTimeout(timeoutId);
                        resolve();
                    };
                    
                    request.onerror = function(event) {
                        clearTimeout(timeoutId);
                        console.error('存储背景图片失败:', event.target.error);
                        reject('存储背景图片失败');
                    };
                } catch (e) {
                    clearTimeout(timeoutId);
                    console.error('IndexedDB事务异常:', e);
                    reject(e);
                }
            }).catch(function(err) {
                clearTimeout(timeoutId);
                reject(err);
            });
        });
    }
    
    function getBackgroundFromIndexedDB(userId) {
        return new Promise(function(resolve, reject) {
            var timeoutId = setTimeout(function() {
                console.warn('IndexedDB读取超时，跳过背景加载');
                resolve(null);
            }, 5000);
            
            initIndexedDB().then(function(db) {
                try {
                    var transaction = db.transaction(['backgrounds'], 'readonly');
                    var store = transaction.objectStore('backgrounds');
                    
                    var request = store.get('background_' + userId);
                    
                    request.onsuccess = function(event) {
                        clearTimeout(timeoutId);
                        var result = event.target.result;
                        resolve(result ? result.image : null);
                    };
                    
                    request.onerror = function(event) {
                        clearTimeout(timeoutId);
                        console.error('读取背景图片失败:', event.target.error);
                        resolve(null);
                    };
                } catch (e) {
                    clearTimeout(timeoutId);
                    console.error('IndexedDB事务异常:', e);
                    resolve(null);
                }
            }).catch(function(err) {
                clearTimeout(timeoutId);
                console.error('IndexedDB初始化失败:', err);
                resolve(null);
            });
        });
    }
    
    function deleteBackgroundFromIndexedDB(userId) {
        return new Promise(function(resolve, reject) {
            var timeoutId = setTimeout(function() {
                console.warn('IndexedDB删除超时');
                resolve();
            }, 10000);
            
            initIndexedDB().then(function(db) {
                try {
                    var transaction = db.transaction(['backgrounds'], 'readwrite');
                    var store = transaction.objectStore('backgrounds');
                    
                    var request = store.delete('background_' + userId);
                    
                    request.onsuccess = function() {
                        clearTimeout(timeoutId);
                        resolve();
                    };
                    
                    request.onerror = function(event) {
                        clearTimeout(timeoutId);
                        console.error('删除背景图片失败:', event.target.error);
                        resolve();
                    };
                } catch (e) {
                    clearTimeout(timeoutId);
                    console.error('IndexedDB事务异常:', e);
                    resolve();
                }
            }).catch(function(err) {
                clearTimeout(timeoutId);
                console.error('IndexedDB初始化失败:', err);
                resolve();
            });
        });
    }
    
    function handleAvatarUpload(event) {
        var file = event.target.files[0];
        var target = event.target;
        
        if (!file) {
            return;
        }
        
        var maxSize = 2 * 1024 * 1024;
        
        if (file.size > maxSize) {
            showAlert('头像文件大小不能超过2MB');
            target.value = '';
            return;
        }
        
        if (!file.type.match('image.*')) {
            showAlert('请选择图片文件');
            target.value = '';
            return;
        }
        
        var reader = new FileReader();
        
        reader.onload = function(e) {
            var base64 = e.target.result;
            // 显示头像编辑窗口
            showAvatarEditor(base64);
            // 清空文件输入框的值，以便下次选择相同文件时也能触发change事件
            target.value = '';
        };
        
        reader.onerror = function() {
            showAlert('头像上传失败，请重试');
            target.value = '';
        };
        
        reader.readAsDataURL(file);
    }
    
    function showAvatarEditor(originalImage) {
        // Inject avatar editor CSS if not present
        if (!asGetById('avatar-editor-styles')) {
            var styleEl = document.createElement('style');
            styleEl.id = 'avatar-editor-styles';
            styleEl.textContent = `
                .avatar-editor-container { position: fixed; top: 0; left: 0; width: 100%; height: 100%; z-index: 20000; opacity: 0; visibility: hidden; transition: all 0.3s ease; }
                .avatar-editor-container.show { opacity: 1; visibility: visible; }
                .avatar-editor-overlay { position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.7); }
                .avatar-editor-content { position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: white; overflow: hidden; transform: scale(0.9); transition: transform 0.3s ease; display: flex; flex-direction: column; }
                .avatar-editor-container.show .avatar-editor-content { transform: scale(1); }
                .avatar-editor-header { display: flex; justify-content: space-between; align-items: center; padding: 20px; border-bottom: 1px solid #eee; background: #f8f9fa; }
                .avatar-editor-header h3 { margin: 0; font-size: 18px; font-weight: bold; color: #333; }
                .close-editor-btn { background: none; border: none; font-size: 24px; cursor: pointer; color: #666; padding: 0; width: 30px; height: 30px; display: flex; align-items: center; justify-content: center; border-radius: 50%; transition: all 0.3s ease; }
                .close-editor-btn:hover { background: #eee; color: #333; }
                .avatar-editor-body { display: flex; padding: 20px; gap: 20px; flex: 1; overflow-y: auto; }
                .editor-preview { display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 300px; flex: 1; }
                .preview-container { position: relative; width: 100%; max-width: 100%; background: #f8f9fa; border-radius: 8px; overflow: hidden; display: inline-block; }
                #editorImage { display: block; max-width: 100%; max-height: 75vh; object-fit: contain; margin: 0 auto; }
                .crop-overlay { position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; pointer-events: none; }
                .crop-overlay::before { content: ''; width: 80%; height: 80%; background: transparent; border: 2px dashed #fff; }
                .editor-tools { flex: 1; min-width: 300px; display: flex; flex-direction: column; gap: 20px; }
                .avatar-editor-footer { display: flex; justify-content: flex-end; gap: 10px; padding: 20px; border-top: 1px solid #eee; background: #f8f9fa; }
                .avatar-editor-footer button { padding: 10px 24px; border: none; border-radius: 8px; font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.2s ease; }
                .avatar-editor-footer .cancel-btn { background: #e0e0e0; color: #333; }
                .avatar-editor-footer .cancel-btn:hover { background: #d0d0d0; }
                .avatar-editor-footer .confirm-btn { background: linear-gradient(135deg, #d45d79 0%, #e67e8a 100%); color: white; }
                .avatar-editor-footer .confirm-btn:hover { transform: translateY(-1px); box-shadow: 0 4px 12px rgba(212,93,121,0.3); }
                .filter-btn.active { background: #d45d79 !important; color: white !important; border-color: #d45d79 !important; }
                .crop-btn.active { background: #d45d79 !important; color: white !important; border-color: #d45d79 !important; }
            `;
            document.head.appendChild(styleEl);
        }
        
        // 创建头像编辑窗口
        var editorContainer = document.createElement('div');
        editorContainer.className = 'avatar-editor-container';
        editorContainer.innerHTML = `
            <div class="avatar-editor-overlay"></div>
            <div class="avatar-editor-content">
                <div class="avatar-editor-header">
                    <h3>编辑头像</h3>
                    <button class="close-editor-btn">&times;</button>
                </div>
                <div class="avatar-editor-body">
                    <div class="editor-preview">
                        <div class="preview-container">
                            <img id="editorImage" src="${originalImage}" alt="头像预览">
                            <div class="crop-overlay"></div>
                        </div>
                        <div class="image-info">
                            <span id="imageSize"></span>
                        </div>
                    </div>
                    <div class="editor-tools">
                        <div class="two-factor-item">
                            <div class="two-factor-info" style="display: flex; align-items: center; gap: 12px;">
                                <i class="fas fa-signature" style="color: #3498db; font-size: 18px; flex-shrink: 0;"></i>
                                <h4 style="margin: 0;">头像名称</h4>
                            </div>
                            <input type="text" id="avatarNameInput" placeholder="输入头像名称" style="width: 200px; padding: 8px; border: 1px solid #ddd; border-radius: 8px;">
                        </div>
                        <div class="two-factor-item">
                            <div class="two-factor-info" style="display: flex; align-items: center; gap: 12px;">
                                <i class="fas fa-crop" style="color: #3498db; font-size: 18px; flex-shrink: 0;"></i>
                                <h4 style="margin: 0;">裁剪</h4>
                            </div>
                            <div class="crop-tools" style="display: flex; gap: 8px;">
                                <button class="crop-btn" data-size="1:1">1:1</button>
                                <button class="crop-btn" data-size="4:3">4:3</button>
                                <button class="crop-btn" data-size="16:9">16:9</button>
                            </div>
                        </div>
                        <div class="two-factor-item">
                            <div class="two-factor-info" style="display: flex; align-items: center; gap: 12px;">
                                <i class="fas fa-image" style="color: #3498db; font-size: 18px; flex-shrink: 0;"></i>
                                <h4 style="margin: 0;">滤镜</h4>
                            </div>
                            <div class="filter-tools" style="display: flex; gap: 8px;">
                                <button class="filter-btn" data-filter="none">原图</button>
                                <button class="filter-btn" data-filter="grayscale">黑白</button>
                                <button class="filter-btn" data-filter="sepia">复古</button>
                                <button class="filter-btn" data-filter="blur">模糊</button>
                                <button class="filter-btn" data-filter="brightness">明亮</button>
                            </div>
                        </div>
                        <div class="two-factor-item">
                            <div class="two-factor-info" style="display: flex; align-items: center; gap: 12px;">
                                <i class="fas fa-sun" style="color: #3498db; font-size: 18px; flex-shrink: 0;"></i>
                                <h4 style="margin: 0;">亮度</h4>
                            </div>
                            <div style="display: flex; align-items: center; gap: 10px; width: 200px;">
                                <input type="range" id="brightnessRange" min="0" max="200" value="100">
                                <span id="brightnessValue">100%</span>
                            </div>
                        </div>
                        <div class="two-factor-item">
                            <div class="two-factor-info" style="display: flex; align-items: center; gap: 12px;">
                                <i class="fas fa-adjust" style="color: #3498db; font-size: 18px; flex-shrink: 0;"></i>
                                <h4 style="margin: 0;">对比度</h4>
                            </div>
                            <div style="display: flex; align-items: center; gap: 10px; width: 200px;">
                                <input type="range" id="contrastRange" min="0" max="200" value="100">
                                <span id="contrastValue">100%</span>
                            </div>
                        </div>
                        <div class="two-factor-item">
                            <div class="two-factor-info" style="display: flex; align-items: center; gap: 12px;">
                                <i class="fas fa-palette" style="color: #3498db; font-size: 18px; flex-shrink: 0;"></i>
                                <h4 style="margin: 0;">饱和度</h4>
                            </div>
                            <div style="display: flex; align-items: center; gap: 10px; width: 200px;">
                                <input type="range" id="saturationRange" min="0" max="200" value="100">
                                <span id="saturationValue">100%</span>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="avatar-editor-footer">
                    <button class="cancel-btn">取消</button>
                    <button class="confirm-btn">确认</button>
                </div>
            </div>
        `;
        
        asAppendLayer(editorContainer);
        
        // 添加动画
        setTimeout(function() {
            editorContainer.classList.add('show');
        }, 10);
        
        // 绑定事件
        var editorImage = asGetById('editorImage');
        var brightnessRange = asGetById('brightnessRange');
        var contrastRange = asGetById('contrastRange');
        var saturationRange = asGetById('saturationRange');
        
        // 滤镜按钮事件
        asQueryAll('.filter-btn').forEach(function(btn) {
            btn.addEventListener('click', function() {
                asQueryAll('.filter-btn').forEach(function(b) {
                    b.classList.remove('active');
                });
                this.classList.add('active');
                
                var filter = this.getAttribute('data-filter');
                updateImageStyle();
            });
        });
        
        // 裁剪按钮事件
        asQueryAll('.crop-btn').forEach(function(btn) {
            btn.addEventListener('click', function() {
                asQueryAll('.crop-btn').forEach(function(b) {
                    b.classList.remove('active');
                });
                this.classList.add('active');
                
                var size = this.getAttribute('data-size');
                var ratioParts = size.split(':');
                var ratio = parseInt(ratioParts[0]) / parseInt(ratioParts[1]);
                
                // 根据选择的比例调整裁剪区域
                var editorImage = asGetById('editorImage');
                var imgRatio = editorImage.naturalWidth / editorImage.naturalHeight;
                
                var newWidth, newHeight;
                
                if (ratio > imgRatio) {
                    // 宽屏比例，以高度为准
                    newHeight = 0.4;
                    newWidth = newHeight * ratio;
                } else {
                    // 竖屏或正方形比例，以宽度为准
                    newWidth = 0.4;
                    newHeight = newWidth / ratio;
                }
                
                // 确保不超过边界
                newWidth = Math.min(newWidth, 0.9);
                newHeight = Math.min(newHeight, 0.9);
                
                // 居中裁剪区域
                cropArea.x = (1 - newWidth) / 2;
                cropArea.y = (1 - newHeight) / 2;
                cropArea.width = newWidth;
                cropArea.height = newHeight;
                
                // 更新裁剪区域显示
                updateCropOverlay();
            });
        });
        
        // 调整滑块事件
        brightnessRange.addEventListener('input', updateImageStyle);
        contrastRange.addEventListener('input', updateImageStyle);
        saturationRange.addEventListener('input', updateImageStyle);
        
        // 关闭按钮事件
        asQuery('.close-editor-btn').addEventListener('click', function() {
            closeAvatarEditor(editorContainer);
        });
        
        // 取消按钮事件
        asQuery('.cancel-btn').addEventListener('click', function() {
            closeAvatarEditor(editorContainer);
        });
        
        // 确认按钮事件
        asQuery('.confirm-btn').addEventListener('click', function() {
            // 获取头像名称
            var avatarName = asGetById('avatarNameInput').value;
            // 保存编辑后的头像
            saveEditedAvatar(originalImage, editorContainer, cropArea, avatarName);
        });
        
        // 点击遮罩关闭
        asQuery('.avatar-editor-overlay').addEventListener('click', function() {
            closeAvatarEditor(editorContainer);
        });
        
        // 显示图片原始尺寸
        var editorImage = asGetById('editorImage');
        var imageSizeElement = asGetById('imageSize');
        
        editorImage.onload = function() {
            var width = this.naturalWidth;
            var height = this.naturalHeight;
            imageSizeElement.textContent = `原始尺寸: ${width} × ${height}`;
        };
        
        // 初始化裁剪区域
        var cropOverlay = asQuery('.crop-overlay');
        var cropArea = {
            x: 0.3, // 相对于图片的百分比，使裁剪框位于中央
            y: 0.3,
            width: 0.4, // 较小的初始尺寸
            height: 0.4
        };
        
        // 绘制裁剪区域
        function updateCropOverlay() {
            var editorImage = asGetById('editorImage');
            var previewContainer = asQuery('.preview-container');
            
            // 获取图片实际尺寸
            var imgWidth = editorImage.naturalWidth;
            var imgHeight = editorImage.naturalHeight;
            
            // 获取预览容器尺寸
            var containerWidth = previewContainer.offsetWidth;
            var containerHeight = previewContainer.offsetHeight;
            
            // 计算图片在预览容器中的实际显示尺寸
            var imgDisplayWidth, imgDisplayHeight;
            var imgRatio = imgWidth / imgHeight;
            var containerRatio = containerWidth / containerHeight;
            
            if (imgRatio > containerRatio) {
                imgDisplayWidth = containerWidth;
                imgDisplayHeight = containerWidth / imgRatio;
            } else {
                imgDisplayHeight = containerHeight;
                imgDisplayWidth = containerHeight * imgRatio;
            }
            
            // 计算图片在预览容器中的偏移量
            var imgOffsetX = (containerWidth - imgDisplayWidth) / 2;
            var imgOffsetY = (containerHeight - imgDisplayHeight) / 2;
            
            // 确保裁剪区域不会超出图片边界
            var maxWidth = Math.min(cropArea.width, 1 - cropArea.x);
            var maxHeight = Math.min(cropArea.height, 1 - cropArea.y);
            
            // 计算裁剪区域的实际像素位置和大小
            var cropX = imgOffsetX + (cropArea.x * imgDisplayWidth);
            var cropY = imgOffsetY + (cropArea.y * imgDisplayHeight);
            var cropWidth = maxWidth * imgDisplayWidth;
            var cropHeight = maxHeight * imgDisplayHeight;
            
            // 设置裁剪区域样式
            cropOverlay.style.left = cropX + 'px';
            cropOverlay.style.top = cropY + 'px';
            cropOverlay.style.width = cropWidth + 'px';
            cropOverlay.style.height = cropHeight + 'px';
            cropOverlay.style.background = 'transparent';
            cropOverlay.style.border = '2px dashed #d45d79';
            cropOverlay.style.display = 'block';
            cropOverlay.style.pointerEvents = 'auto';
        }
        
        // 初始化裁剪区域
        updateCropOverlay();
        
        // 裁剪区域拖动功能
        var isDragging = false;
        var dragStart = { x: 0, y: 0 };
        var cropStart = { ...cropArea };
        
        cropOverlay.addEventListener('mousedown', function(e) {
            isDragging = true;
            var rect = cropOverlay.getBoundingClientRect();
            dragStart.x = e.clientX;
            dragStart.y = e.clientY;
            cropStart = { ...cropArea };
        });
        
        document.addEventListener('mousemove', function(e) {
            if (!isDragging) return;
            
            var editorImage = asGetById('editorImage');
            var previewContainer = asQuery('.preview-container');
            
            // 获取图片实际尺寸
            var imgWidth = editorImage.naturalWidth;
            var imgHeight = editorImage.naturalHeight;
            
            // 获取预览容器尺寸
            var containerWidth = previewContainer.offsetWidth;
            var containerHeight = previewContainer.offsetHeight;
            
            // 计算图片在预览容器中的实际显示尺寸
            var imgDisplayWidth, imgDisplayHeight;
            var imgRatio = imgWidth / imgHeight;
            var containerRatio = containerWidth / containerHeight;
            
            if (imgRatio > containerRatio) {
                imgDisplayWidth = containerWidth;
                imgDisplayHeight = containerWidth / imgRatio;
            } else {
                imgDisplayHeight = containerHeight;
                imgDisplayWidth = containerHeight * imgRatio;
            }
            
            var deltaX = (e.clientX - dragStart.x) / imgDisplayWidth;
            var deltaY = (e.clientY - dragStart.y) / imgDisplayHeight;
            
            // 更新裁剪区域位置，确保不会超出图片边界
            cropArea.x = Math.max(0, Math.min(1 - cropArea.width, cropStart.x + deltaX));
            cropArea.y = Math.max(0, Math.min(1 - cropArea.height, cropStart.y + deltaY));
            
            updateCropOverlay();
        });
        
        document.addEventListener('mouseup', function() {
            isDragging = false;
        });
        
        // 裁剪区域调整大小功能
        var resizeHandles = ['nw', 'ne', 'sw', 'se', 'n', 'e', 's', 'w'];
        
        // 创建调整大小的手柄
        resizeHandles.forEach(function(position) {
            var handle = document.createElement('div');
            handle.className = 'resize-handle ' + position;
            cropOverlay.appendChild(handle);
            
            handle.addEventListener('mousedown', function(e) {
                e.stopPropagation();
                isResizing = true;
                resizePosition = position;
                dragStart.x = e.clientX;
                dragStart.y = e.clientY;
                cropStart = { ...cropArea };
            });
        });
        
        var isResizing = false;
        var resizePosition = '';
        
        document.addEventListener('mousemove', function(e) {
            if (!isResizing) return;
            
            var editorImage = asGetById('editorImage');
            var previewContainer = asQuery('.preview-container');
            
            // 获取图片实际尺寸
            var imgWidth = editorImage.naturalWidth;
            var imgHeight = editorImage.naturalHeight;
            
            // 获取预览容器尺寸
            var containerWidth = previewContainer.offsetWidth;
            var containerHeight = previewContainer.offsetHeight;
            
            // 计算图片在预览容器中的实际显示尺寸
            var imgDisplayWidth, imgDisplayHeight;
            var imgRatio = imgWidth / imgHeight;
            var containerRatio = containerWidth / containerHeight;
            
            if (imgRatio > containerRatio) {
                imgDisplayWidth = containerWidth;
                imgDisplayHeight = containerWidth / imgRatio;
            } else {
                imgDisplayHeight = containerHeight;
                imgDisplayWidth = containerHeight * imgRatio;
            }
            
            var deltaX = (e.clientX - dragStart.x) / imgDisplayWidth;
            var deltaY = (e.clientY - dragStart.y) / imgDisplayHeight;
            
            // 根据手柄位置调整裁剪区域，确保不会超出图片边界
            switch (resizePosition) {
                case 'nw':
                    cropArea.x = Math.max(0, cropStart.x + deltaX);
                    cropArea.y = Math.max(0, cropStart.y + deltaY);
                    cropArea.width = Math.max(0.2, Math.min(1 - cropArea.x, cropStart.width - deltaX));
                    cropArea.height = Math.max(0.2, Math.min(1 - cropArea.y, cropStart.height - deltaY));
                    break;
                case 'ne':
                    cropArea.y = Math.max(0, cropStart.y + deltaY);
                    cropArea.width = Math.max(0.2, Math.min(1 - cropStart.x, cropStart.width + deltaX));
                    cropArea.height = Math.max(0.2, Math.min(1 - cropArea.y, cropStart.height - deltaY));
                    break;
                case 'sw':
                    cropArea.x = Math.max(0, cropStart.x + deltaX);
                    cropArea.width = Math.max(0.2, Math.min(1 - cropArea.x, cropStart.width - deltaX));
                    cropArea.height = Math.max(0.2, Math.min(1 - cropStart.y, cropStart.height + deltaY));
                    break;
                case 'se':
                    cropArea.width = Math.max(0.2, Math.min(1 - cropStart.x, cropStart.width + deltaX));
                    cropArea.height = Math.max(0.2, Math.min(1 - cropStart.y, cropStart.height + deltaY));
                    break;
                case 'n':
                    cropArea.y = Math.max(0, cropStart.y + deltaY);
                    cropArea.height = Math.max(0.2, Math.min(1 - cropArea.y, cropStart.height - deltaY));
                    break;
                case 'e':
                    cropArea.width = Math.max(0.2, Math.min(1 - cropStart.x, cropStart.width + deltaX));
                    break;
                case 's':
                    cropArea.height = Math.max(0.2, Math.min(1 - cropStart.y, cropStart.height + deltaY));
                    break;
                case 'w':
                    cropArea.x = Math.max(0, cropStart.x + deltaX);
                    cropArea.width = Math.max(0.2, Math.min(1 - cropArea.x, cropStart.width - deltaX));
                    break;
            }
            
            updateCropOverlay();
        });
        
        document.addEventListener('mouseup', function() {
            isResizing = false;
            resizePosition = '';
        });
        
        function updateImageStyle() {
            var brightness = brightnessRange.value;
            var contrast = contrastRange.value;
            var saturation = saturationRange.value;
            var activeFilter = asQuery('.filter-btn.active');
            var filter = activeFilter ? activeFilter.getAttribute('data-filter') : 'none';
            
            var filterStyle = '';
            if (filter === 'grayscale') {
                filterStyle += 'grayscale(100%) ';
            } else if (filter === 'sepia') {
                filterStyle += 'sepia(100%) ';
            } else if (filter === 'blur') {
                filterStyle += 'blur(3px) ';
            }
            
            filterStyle += `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;
            
            editorImage.style.filter = filterStyle;
        }
    }
    
    function closeAvatarEditor(container) {
        container.classList.remove('show');
        setTimeout(function() {
            asRemoveNode(container);
        }, 300);
    }
    
    function saveEditedAvatar(originalImage, container, cropArea, avatarName) {
        // 获取编辑后的图片
        var editorImage = asGetById('editorImage');
        
        // 创建一个canvas来保存编辑后的图片
        var canvas = document.createElement('canvas');
        var ctx = canvas.getContext('2d');
        
        // 设置canvas大小
        canvas.width = 200;
        canvas.height = 200;
        
        // 应用滤镜和调整
        ctx.filter = editorImage.style.filter;
        
        // 绘制图片（根据裁剪区域）
        var img = new Image();
        img.onload = function() {
            // 计算裁剪区域的实际像素值
            var cropX = cropArea.x * img.width;
            var cropY = cropArea.y * img.height;
            var cropWidth = cropArea.width * img.width;
            var cropHeight = cropArea.height * img.height;
            
            // 绘制裁剪后的图片
            ctx.drawImage(img, cropX, cropY, cropWidth, cropHeight, 0, 0, 200, 200);
            
            // 获取编辑后的base64
            var editedImage = canvas.toDataURL('image/png');
            
            // 保存到用户配置
            var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
            var userIndex = users.findIndex(function(user) {
                return user.username === currentUser.username;
            });
            
            if (userIndex !== -1) {
                if (!users[userIndex].userProfile) {
                    users[userIndex].userProfile = {};
                }
                
                // 初始化自定义头像数组
                if (!users[userIndex].userProfile.customAvatars) {
                    users[userIndex].userProfile.customAvatars = [];
                }
                
                // 限制最大存储头像数量为10个
                var customAvatars = users[userIndex].userProfile.customAvatars;
                if (customAvatars.length >= 10) {
                    // 如果超过10个，移除最早的一个
                    customAvatars.shift();
                }
                
                // 添加新的自定义头像
                var avatarId = 'custom_' + Date.now();
                customAvatars.push({
                    id: avatarId,
                    image: editedImage,
                    name: avatarName,
                    timestamp: Date.now()
                });
                
                // 设置当前使用的头像
                users[userIndex].userProfile.avatar = avatarId;
                localStorage.setItem('registeredUsers', JSON.stringify(users));
                
                // 更新头像显示（仅在account-settings页面）
                if (asQuery('.avatar-selection')) {
                    updateAvatarDisplay();
                }
                
                // 更新左上角头像
                updateSidebarAvatar(users[userIndex]);
                
                // 同步头像到其他页面
                syncAvatarToAllPages(users[userIndex]);
                
                // 更新index.html中的用户名片头像（如果存在）
                if (typeof updateUserCardAvatarDisplay === 'function') {
                    updateUserCardAvatarDisplay(avatarId);
                }
                // 更新右上角个人卡片头像
                if (typeof syncMinimalistUserInfo === 'function') {
                    syncMinimalistUserInfo();
                }
                
                showAlert('头像上传成功');
            }
            
            // 关闭编辑窗口
            closeAvatarEditor(container);
        };
        
        img.src = originalImage;
    }
    
    function updateAvatarDisplay() {
        // 清空现有的头像选项
        var avatarSelection = asQuery('.avatar-selection');
        var customAvatarOption = asGetById('customAvatarOption');
        var uploadAvatarBtn = asGetById('uploadAvatarBtn');
        
        // 保存上传按钮和自定义头像选项
        var uploadBtnHTML = uploadAvatarBtn.outerHTML;
        
        // 清空头像选择区域，只保留系统默认头像
        avatarSelection.innerHTML = '';
        
        // 默认头像名称映射
        var defaultAvatarNames = {
            'user': '用户',
            'robot': '机器人',
            'cat': '猫咪',
            'dog': '狗狗',
            'dragon': '龙',
            'ghost': '幽灵'
        };
        
        // 添加系统默认头像
        var defaultAvatars = ['user', 'robot', 'cat', 'dog', 'dragon', 'ghost'];
        defaultAvatars.forEach(function(avatar) {
            var option = document.createElement('div');
            option.className = 'avatar-option';
            option.setAttribute('data-avatar', avatar);
            option.innerHTML = '<i class="fas fa-' + avatar + '"></i>';
            
            // 添加悬浮卡片（只显示名称）
            var card = document.createElement('div');
            card.className = 'avatar-hover-card';
            card.innerHTML = `
                <div class="avatar-card-content">
                    <div class="avatar-card-header">
                        <input type="text" class="avatar-name-input" readonly value="${defaultAvatarNames[avatar]}" disabled>
                    </div>
                </div>
            `;
            option.appendChild(card);
            
            avatarSelection.appendChild(option);
        });
        
        // 添加用户的自定义头像
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var user = users.find(function(u) {
            return u.username === currentUser.username;
        });
        
        if (user && user.userProfile && user.userProfile.customAvatars) {
            user.userProfile.customAvatars.forEach(function(customAvatar) {
                var option = document.createElement('div');
                option.className = 'avatar-option custom-avatar';
                option.setAttribute('data-avatar', customAvatar.id);
                option.style.backgroundImage = 'url(' + customAvatar.image + ')';
                option.style.backgroundSize = 'cover';
                option.style.backgroundPosition = 'center';
                option.innerHTML = '';
                
                // 添加悬浮卡片
                var card = document.createElement('div');
                card.className = 'avatar-hover-card';
                
                // 格式化日期
                var date = new Date(customAvatar.timestamp);
                var dateStr = date.getFullYear() + '-' + (date.getMonth() + 1).toString().padStart(2, '0') + '-' + date.getDate().toString().padStart(2, '0');
                
                card.innerHTML = `
                    <div class="avatar-card-content">
                        <div class="avatar-card-header">
                            <input type="text" class="avatar-name-input" placeholder="输入头像名称" value="${customAvatar.name || ''}" data-avatar-id="${customAvatar.id}">
                        </div>
                        <div class="avatar-card-info">
                            <span class="avatar-date">添加日期: ${dateStr}</span>
                        </div>
                        <div class="avatar-card-actions">
                            <button class="delete-avatar-btn" data-avatar-id="${customAvatar.id}">删除头像</button>
                        </div>
                    </div>
                `;
                
                option.appendChild(card);
                avatarSelection.appendChild(option);
            });
        }
        
        // 重新绑定事件
        var customAvatarOption = asGetById('customAvatarOption');
        if (customAvatarOption) {
            customAvatarOption.addEventListener('click', function() {
                asGetById('avatarUpload').click();
            });
        }
        
        // 为删除头像按钮添加事件监听器
        asQueryAll('.delete-avatar-btn').forEach(function(btn) {
            btn.addEventListener('click', function(e) {
                e.stopPropagation(); // 阻止事件冒泡
                var avatarId = this.getAttribute('data-avatar-id');
                deleteAvatar(avatarId);
            });
        });
        
        // 为头像名称输入框添加事件监听器
        asQueryAll('.avatar-name-input').forEach(function(input) {
            input.addEventListener('input', function() {
                var avatarId = this.getAttribute('data-avatar-id');
                var name = this.value;
                saveAvatarName(avatarId, name);
            });
        });
        
        // 更新选中状态
        if (user && user.userProfile) {
            var currentAvatar = user.userProfile.avatar;
            updateAvatar(currentAvatar);
        }
    }
    
    function updateBioCount() {
        var bio = asGetById('accountBio').value;
        var count = bio.length;
        asGetById('bioCount').textContent = count;
    }
    
    function deleteAvatar(avatarId) {
        // 显示确认弹窗
        showConfirm('您确认要删除该头像吗？删除后将无法恢复。', function(confirm) {
            if (confirm) {
                var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
                var userIndex = users.findIndex(function(user) {
                    return user.username === currentUser.username;
                });
                
                if (userIndex !== -1 && users[userIndex].userProfile && users[userIndex].userProfile.customAvatars) {
                    // 找到要删除的头像
                    var avatarIndex = users[userIndex].userProfile.customAvatars.findIndex(function(avatar) {
                        return avatar.id === avatarId;
                    });
                    
                    if (avatarIndex !== -1) {
                        // 检查是否是当前使用的头像
                        if (users[userIndex].userProfile.avatar === avatarId) {
                            // 如果是当前使用的头像，切换到默认头像
                            users[userIndex].userProfile.avatar = 'user';
                        }
                        
                        // 删除头像
                        users[userIndex].userProfile.customAvatars.splice(avatarIndex, 1);
                        localStorage.setItem('registeredUsers', JSON.stringify(users));
                        
                        // 更新头像显示
                        updateAvatarDisplay();
                        
                        // 更新左上角头像
                        updateSidebarAvatar(users[userIndex]);
                        
                        // 同步头像到其他页面
                        syncAvatarToAllPages(users[userIndex]);
                        
                        showAlert('头像删除成功');
                    }
                }
            }
        });
    }
    
    function saveAvatarName(avatarId, name) {
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });
        
        if (userIndex !== -1 && users[userIndex].userProfile && users[userIndex].userProfile.customAvatars) {
            var avatar = users[userIndex].userProfile.customAvatars.find(function(avatar) {
                return avatar.id === avatarId;
            });
            
            if (avatar) {
                avatar.name = name;
                localStorage.setItem('registeredUsers', JSON.stringify(users));
            }
        }
    }
    
    function setTheme(theme) {
        asQueryAll('.theme-option').forEach(function(option) {
            option.classList.remove('active');
            if (option.getAttribute('data-theme') === theme) {
                option.classList.add('active');
            }
        });

        var customThemePanel = asGetById('customThemePanel');
        if (customThemePanel) {
            customThemePanel.style.display = theme === 'custom' ? 'block' : 'none';
        }

        var glassThemePanel = asGetById('glassThemePanel');
        if (glassThemePanel) {
            // 毛玻璃主题面板：仅在使用毛玻璃主题时显示
            glassThemePanel.style.display = theme === 'glass' ? 'block' : 'none';
        }

        var darkMode = false;
        if (theme === 'dark') {
            darkMode = true;
        } else if (theme === 'light') {
            darkMode = false;
        } else if (theme === 'auto') {
            darkMode = window.matchMedia('(prefers-color-scheme: dark)').matches;
        }

        SettingsManager.set('darkMode', darkMode);

        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });

        if (userIndex !== -1) {
            if (!users[userIndex].userProfile) {
                users[userIndex].userProfile = {};
            }
            users[userIndex].userProfile.theme = theme;
            localStorage.setItem('registeredUsers', JSON.stringify(users));
        }

        if (theme === 'custom') {
            applyCustomThemeSettings();
        } else if (theme === 'glass' || theme === 'transparent') {
            applyGlassThemeSettings();
        }

        updateThemeDisplay();
    }
    
    function setLanguage(language) {
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });
        
        if (userIndex !== -1) {
            if (!users[userIndex].userProfile) {
                users[userIndex].userProfile = {};
            }
            users[userIndex].userProfile.language = language;
            localStorage.setItem('registeredUsers', JSON.stringify(users));
            
            SettingsManager.set('language', language);
            
            // 使用AccountLangManager更新语言
            AccountLangManager.updateLanguage(language);
            
            showAlert('语言切换成功，页面即将刷新');
            // 语言包已切换，短暂提示后刷新以应用新的界面语言
            setTimeout(function() {
                location.reload();
            }, 900);
        }
    }
    
    function getCustomThemeColor() {
        var rgbMode = asQuery('.color-mode-btn.active').getAttribute('data-mode') === 'rgb';
        
        if (rgbMode) {
            var r = asGetById('redSlider').value;
            var g = asGetById('greenSlider').value;
            var b = asGetById('blueSlider').value;
            return 'rgb(' + r + ', ' + g + ', ' + b + ')';
        } else {
            return asGetById('customColorPicker').value;
        }
    }
    
    function updateThemePreview() {
        var color = getCustomThemeColor();
        var opacity = asGetById('opacitySlider').value;
        var contrast = asGetById('contrastSlider').value;
        
        var previewBox = asGetById('themePreviewBox');
        if (previewBox) {
            previewBox.style.backgroundColor = color.replace(')', ', ' + opacity + ')');
            previewBox.style.filter = 'contrast(' + contrast + ')';
        }
    }
    
    function applyCustomThemeSettings() {
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });
        
        if (userIndex !== -1 && users[userIndex].userProfile && users[userIndex].userProfile.customTheme) {
            var customTheme = users[userIndex].userProfile.customTheme;
            
            if (customTheme.rgbMode) {
                asGetById('redSlider').value = customTheme.r;
                asGetById('greenSlider').value = customTheme.g;
                asGetById('blueSlider').value = customTheme.b;
                asGetById('redValue').textContent = customTheme.r;
                asGetById('greenValue').textContent = customTheme.g;
                asGetById('blueValue').textContent = customTheme.b;
                
                asQueryAll('.color-mode-btn').forEach(function(btn) {
                    btn.classList.remove('active');
                    if (btn.getAttribute('data-mode') === 'rgb') {
                        btn.classList.add('active');
                    }
                });
                asGetById('rgbControls').style.display = 'flex';
                asGetById('paletteControls').style.display = 'none';
            } else {
                asGetById('customColorPicker').value = customTheme.color;
                
                asQueryAll('.color-mode-btn').forEach(function(btn) {
                    btn.classList.remove('active');
                    if (btn.getAttribute('data-mode') === 'palette') {
                        btn.classList.add('active');
                    }
                });
                asGetById('rgbControls').style.display = 'none';
                asGetById('paletteControls').style.display = 'flex';
            }
            
            asGetById('opacitySlider').value = customTheme.opacity;
            asGetById('opacityValue').textContent = Math.round(customTheme.opacity * 100) + '%';
            
            asGetById('contrastSlider').value = customTheme.contrast;
            asGetById('contrastValue').textContent = Math.round(customTheme.contrast * 100) + '%';
            
            updateThemePreview();
        }
    }
    
    function saveCustomTheme() {
        var rgbMode = asQuery('.color-mode-btn.active').getAttribute('data-mode') === 'rgb';
        var customTheme = {
            rgbMode: rgbMode,
            opacity: parseFloat(asGetById('opacitySlider').value),
            contrast: parseFloat(asGetById('contrastSlider').value)
        };
        
        if (rgbMode) {
            customTheme.r = parseInt(asGetById('redSlider').value);
            customTheme.g = parseInt(asGetById('greenSlider').value);
            customTheme.b = parseInt(asGetById('blueSlider').value);
        } else {
            customTheme.color = asGetById('customColorPicker').value;
        }
        
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });
        
        if (userIndex !== -1) {
            if (!users[userIndex].userProfile) {
                users[userIndex].userProfile = {};
            }
            users[userIndex].userProfile.customTheme = customTheme;
            localStorage.setItem('registeredUsers', JSON.stringify(users));
        }
        
        applyCustomThemeToPage(customTheme);
        showAlert('自定义主题已应用');
    }
    
    function resetCustomTheme() {
        asGetById('redSlider').value = 255;
        asGetById('greenSlider').value = 255;
        asGetById('blueSlider').value = 255;
        asGetById('redValue').textContent = '255';
        asGetById('greenValue').textContent = '255';
        asGetById('blueValue').textContent = '255';
        
        asGetById('customColorPicker').value = '#FF6B6B';
        
        asGetById('opacitySlider').value = 1;
        asGetById('opacityValue').textContent = '100%';
        
        asGetById('contrastSlider').value = 1;
        asGetById('contrastValue').textContent = '100%';
        
        asQueryAll('.color-swatch').forEach(function(s) {
            s.classList.remove('selected');
        });
        
        updateThemePreview();
        showAlert('自定义主题已重置');
    }
    
    function applyCustomThemeToPage(customTheme) {
        var color;
        if (customTheme.rgbMode) {
            color = 'rgba(' + customTheme.r + ', ' + customTheme.g + ', ' + customTheme.b + ', ' + customTheme.opacity + ')';
        } else {
            var hex = customTheme.color;
            var r = parseInt(hex.slice(1, 3), 16);
            var g = parseInt(hex.slice(3, 5), 16);
            var b = parseInt(hex.slice(5, 7), 16);
            color = 'rgba(' + r + ', ' + g + ', ' + b + ', ' + customTheme.opacity + ')';
        }
        
        var embedded = isAsEmbedded();
        var styleId = embedded ? 'as-custom-theme-style' : 'custom-theme-style';
        var scopePrefix = embedded ? '#accountSettingsRoot ' : '';
        var style = document.createElement('style');
        style.id = styleId;
        var existingStyle = asGetById(styleId);
        if (existingStyle) {
            existingStyle.remove();
        }
        
        style.textContent = `
            :root {
                --custom-primary-color: ${color};
                --custom-contrast: ${customTheme.contrast};
            }
            ${scopePrefix}.settings-container {
                filter: contrast(${customTheme.contrast});
            }
            ${scopePrefix}.section-card {
                background: ${color};
            }
        `;
        document.head.appendChild(style);
    }
    
    function updateThemeDisplay() {
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });

        // 移除所有主题类
        document.body.classList.remove('dark-mode', 'glass-mode', 'transparent-mode');

        if (userIndex !== -1 && users[userIndex].userProfile) {
            var theme = users[userIndex].userProfile.theme;

            if (theme === 'dark') {
                document.body.classList.add('dark-mode');
            } else if (theme === 'glass') {
                document.body.classList.add('glass-mode');

                if (users[userIndex].userProfile.glassTheme) {
                    var glassTheme = users[userIndex].userProfile.glassTheme;
                    applyGlassThemeToPage(glassTheme);
                }
            } else if (theme === 'transparent') {
                document.body.classList.add('glass-mode', 'transparent-mode');

                if (users[userIndex].userProfile.glassTheme) {
                    var glassThemeForTransparent = users[userIndex].userProfile.glassTheme;
                    applyGlassThemeToPage(glassThemeForTransparent);
                }
            }

            if (users[userIndex].userProfile.customTheme) {
                var customTheme = users[userIndex].userProfile.customTheme;
                applyCustomThemeToPage(customTheme);
            }
        }
    }
    
    function applyGlassThemeSettings() {
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });
        
        if (userIndex !== -1 && users[userIndex].userProfile && users[userIndex].userProfile.glassTheme) {
            var glassTheme = users[userIndex].userProfile.glassTheme;
            
            if (asGetById('glassOpacitySlider')) {
                asGetById('glassOpacitySlider').value = glassTheme.opacity;
                asGetById('glassOpacityValue').textContent = Math.round(glassTheme.opacity * 100) + '%';
            }
            
            if (asGetById('glassBlurSlider')) {
                asGetById('glassBlurSlider').value = glassTheme.blur;
                asGetById('glassBlurValue').textContent = glassTheme.blur + 'px';
            }
            
            updateGlassThemePreview();
        }
    }
    
    function updateGlassThemePreview() {
        var opacity = parseFloat(asGetById('glassOpacitySlider').value);
        var blur = parseInt(asGetById('glassBlurSlider').value);
        
        // 使用默认颜色
        var rgbaColor = 'rgba(255, 255, 255, ' + opacity + ')';
        
        var previewBox = asGetById('glassPreviewBox');
        if (previewBox) {
            previewBox.style.background = rgbaColor;
            previewBox.style.backdropFilter = 'blur(' + blur + 'px)';
            previewBox.style.webkitBackdropFilter = 'blur(' + blur + 'px)';
        }
    }
    
    function saveGlassTheme() {
        var glassTheme = {
            opacity: parseFloat(asGetById('glassOpacitySlider').value),
            blur: parseInt(asGetById('glassBlurSlider').value)
        };
        
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });
        
        if (userIndex !== -1) {
            if (!users[userIndex].userProfile) {
                users[userIndex].userProfile = {};
            }
            users[userIndex].userProfile.glassTheme = glassTheme;
            localStorage.setItem('registeredUsers', JSON.stringify(users));
        }
        
        // 同时保存到全局设置中，以便其他页面（登录页、游戏大厅）可以访问
        localStorage.setItem('glassThemeSettings', JSON.stringify(glassTheme));
        
        applyGlassThemeToPage(glassTheme);
        showAlert('毛玻璃主题已应用');
    }
    
    function resetGlassTheme() {
        if (asGetById('glassOpacitySlider')) {
            asGetById('glassOpacitySlider').value = 0.2;
            asGetById('glassOpacityValue').textContent = '20%';
        }
        
        if (asGetById('glassBlurSlider')) {
            asGetById('glassBlurSlider').value = 10;
            asGetById('glassBlurValue').textContent = '10px';
        }
        
        // 重置全局设置
        var defaultGlassTheme = {
            opacity: 0.2,
            blur: 10
        };
        localStorage.setItem('glassThemeSettings', JSON.stringify(defaultGlassTheme));
        
        updateGlassThemePreview();
        showAlert('毛玻璃主题已重置');
    }
    
    function applyGlassThemeToPage(glassTheme) {
        // 使用默认颜色
        var rgbaColor = 'rgba(255, 255, 255, ' + glassTheme.opacity + ')';
        
        if (isAsEmbedded()) {
            // 同步应用到启动器全局（若 index 提供全局实现）
            if (typeof window.applyGlassThemeToPage === 'function' && window.applyGlassThemeToPage !== applyGlassThemeToPage) {
                try { window.applyGlassThemeToPage(glassTheme); } catch (e) {}
            }
            var existingAsStyle = document.getElementById('as-glass-theme-style');
            if (existingAsStyle) existingAsStyle.remove();
            var asStyle = document.createElement('style');
            asStyle.id = 'as-glass-theme-style';
            asStyle.textContent = `
                body.glass-mode #accountSettingsRoot .section-card {
                    background: ${rgbaColor};
                    backdrop-filter: blur(${glassTheme.blur}px);
                    -webkit-backdrop-filter: blur(${glassTheme.blur}px);
                    border: 1px solid rgba(255, 255, 255, 0.3);
                    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1), 0 0 0 1px rgba(255, 255, 255, 0.5);
                }
                body.glass-mode.dark-mode #accountSettingsRoot .section-card {
                    background: rgba(30, 30, 50, ${glassTheme.opacity});
                    border: 1px solid rgba(255, 255, 255, 0.1);
                    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3), 0 0 0 1px rgba(255, 255, 255, 0.1);
                }
            `;
            document.head.appendChild(asStyle);
            return;
        }
        
        var style = document.createElement('style');
        style.id = 'glass-theme-style';
        var existingStyle = asGetById('glass-theme-style');
        if (existingStyle) {
            existingStyle.remove();
        }
        
        style.textContent = `
            :root {
                --glass-background: ${rgbaColor};
                --glass-blur: ${glassTheme.blur}px;
            }
            
            body.glass-mode .sidebar {
                background: ${rgbaColor};
                backdrop-filter: blur(${glassTheme.blur}px);
                -webkit-backdrop-filter: blur(${glassTheme.blur}px);
                border-right: 1px solid rgba(255, 255, 255, 0.3);
            }
            
            body.glass-mode .settings-container {
                background: ${rgbaColor};
                backdrop-filter: blur(${glassTheme.blur}px);
                -webkit-backdrop-filter: blur(${glassTheme.blur}px);
                border: 1px solid rgba(255, 255, 255, 0.3);
            }
            
            body.glass-mode .section-card {
                background: ${rgbaColor};
                backdrop-filter: blur(${glassTheme.blur}px);
                -webkit-backdrop-filter: blur(${glassTheme.blur}px);
                border: 1px solid rgba(255, 255, 255, 0.3);
                box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1), 0 0 0 1px rgba(255, 255, 255, 0.5);
            }
            
            body.glass-mode .menu-item {
                border-bottom: 1px solid rgba(255, 255, 255, 0.2);
            }
            
            body.glass-mode .menu-item:hover {
                background: rgba(255, 255, 255, 0.1);
            }
            
            body.glass-mode .menu-item.active {
                background: rgba(255, 255, 255, 0.2);
            }
            
            /* 暗色模式下的毛玻璃效果 */
            body.glass-mode.dark-mode .sidebar {
                background: rgba(30, 30, 50, ${glassTheme.opacity});
                border-right: 1px solid rgba(255, 255, 255, 0.1);
            }
            
            body.glass-mode.dark-mode .settings-container {
                background: rgba(30, 30, 50, ${glassTheme.opacity});
                border: 1px solid rgba(255, 255, 255, 0.1);
            }
            
            body.glass-mode.dark-mode .section-card {
                background: rgba(30, 30, 50, ${glassTheme.opacity});
                border: 1px solid rgba(255, 255, 255, 0.1);
                box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3), 0 0 0 1px rgba(255, 255, 255, 0.1);
            }
            
            body.glass-mode.dark-mode .menu-item {
                border-bottom: 1px solid rgba(255, 255, 255, 0.1);
            }
            
            body.glass-mode.dark-mode .menu-item:hover {
                background: rgba(255, 255, 255, 0.05);
            }
            
            body.glass-mode.dark-mode .menu-item.active {
                background: rgba(255, 255, 255, 0.1);
            }
        `;
        document.head.appendChild(style);
    }
    
    function saveSetting(setting, value) {
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });
        
        if (userIndex !== -1) {
            if (!users[userIndex].userProfile) {
                users[userIndex].userProfile = {};
            }
            users[userIndex].userProfile[setting] = value;
            localStorage.setItem('registeredUsers', JSON.stringify(users));
            
            // 如果是GPU加速设置，立即应用
            if (setting === 'gpuAcceleration') {
                applyGpuAcceleration();
            }
            
            // 如果是隐藏UI设置，更新页面时钟开关状态
            if (setting === 'hideUiEnabled') {
                updatePageClockToggleState();
            }
            
            // 同步 5 个隐私好友设置到 SettingsManager/appSettings，实现与名片「好友设置」双向同步
            var PRIVACY_KEYS = ['publicProfile', 'showOnlineStatus', 'allowFriendRequests', 'strangerMessages', 'readReceipts'];
            if (PRIVACY_KEYS.indexOf(setting) !== -1) {
                try {
                    if (typeof SettingsManager !== 'undefined' && typeof SettingsManager.set === 'function') {
                        SettingsManager.set(setting, value);
                    } else {
                        var s = {};
                        try { s = JSON.parse(localStorage.getItem('appSettings') || '{}'); } catch (e) { s = {}; }
                        s[setting] = value;
                        localStorage.setItem('appSettings', JSON.stringify(s));
                    }
                } catch (e) {
                    console.warn('[saveSetting] 同步好友设置到 SettingsManager 失败:', e);
                }
            }
        }
    }
    
    function updatePageClockToggleState() {
        var hideUiEnabled = asGetById('hideUiEnabled').checked;
        var pageClockEnabled = asGetById('pageClockEnabled');
        var pageClockSlider = pageClockEnabled ? pageClockEnabled.nextElementSibling : null;
        var pageClockHint = asGetById('pageClockDisabledHint');
        var pageClockSubFeatures = asGetById('pageClockSubFeatures');
        
        if (pageClockEnabled) {
            if (hideUiEnabled) {
                pageClockEnabled.disabled = false;
                pageClockEnabled.classList.remove('disabled');
                if (pageClockSlider) {
                    pageClockSlider.classList.remove('disabled');
                }
                if (pageClockHint) {
                    pageClockHint.style.display = 'none';
                }
                if (pageClockSubFeatures && pageClockEnabled.checked) {
                    pageClockSubFeatures.style.display = 'block';
                }
            } else {
                pageClockEnabled.disabled = true;
                pageClockEnabled.checked = false;
                pageClockEnabled.classList.add('disabled');
                if (pageClockSlider) {
                    pageClockSlider.classList.add('disabled');
                }
                if (pageClockHint) {
                    pageClockHint.style.display = 'block';
                }
                if (pageClockSubFeatures) {
                    pageClockSubFeatures.style.display = 'none';
                }
                var timedStartToggle = asGetById('pageClockTimedStart');
                var timedStartMinutesInput = asGetById('timedStartMinutes');
                var timedStartSecondsInput = asGetById('timedStartSeconds');
                var timedStartOptions = asGetById('timedStartOptions');
                if (timedStartToggle) {
                    timedStartToggle.checked = false;
                }
                if (timedStartMinutesInput) {
                    timedStartMinutesInput.value = 5;
                }
                if (timedStartSecondsInput) {
                    timedStartSecondsInput.value = 0;
                }
                if (timedStartOptions) {
                    timedStartOptions.style.display = 'none';
                }
                saveSetting('pageClockEnabled', false);
                saveSetting('pageClockTimedStart', false);
                saveSetting('timedStartMinutes', 5);
                saveSetting('timedStartSeconds', 0);
            }
        }
    }
    
    function updatePageClockSubFeaturesVisibility() {
        var pageClockEnabled = asGetById('pageClockEnabled');
        var pageClockSubFeatures = asGetById('pageClockSubFeatures');
        var timedStartToggle = asGetById('pageClockTimedStart');
        var timedStartOptions = asGetById('timedStartOptions');
        
        if (pageClockSubFeatures && pageClockEnabled) {
            if (pageClockEnabled.checked && !pageClockEnabled.disabled) {
                pageClockSubFeatures.style.display = 'block';
            } else {
                pageClockSubFeatures.style.display = 'none';
            }
        }
        
        if (timedStartOptions && timedStartToggle) {
            timedStartOptions.style.display = timedStartToggle.checked ? 'block' : 'none';
        }
    }
    
    function loadVersionInfo() {
        // 使用版本管理文件中的login版本号
        var loginVersion = '未知版本';
        if (typeof getVersion === 'function') {
            loginVersion = getVersion('login');
        }
        
        // 更新版本号显示
        var versionNumberElement = asGetById('versionNumber');
        if (versionNumberElement) {
            versionNumberElement.textContent = loginVersion;
        }
        
        // 更新侧边栏版本号显示
        var sidebarVersionElement = asGetById('asSidebarVersion');
        if (sidebarVersionElement) {
            sidebarVersionElement.textContent = '' + loginVersion;
        }
        
        var securityResponseDateElement = asGetById('securityResponseDate');
        if (securityResponseDateElement) {
            securityResponseDateElement.textContent = '2024-01-15';
        }
        var versionUpdateTimeElement = asGetById('versionUpdateTime');
        if (versionUpdateTimeElement) {
            versionUpdateTimeElement.textContent = '2024-01-15 10:30:00';
        }
        
        var deviceId = localStorage.getItem('deviceUniqueId');
        if (!deviceId) {
            deviceId = generateDeviceId();
            localStorage.setItem('deviceUniqueId', deviceId);
        }
        var deviceUniqueIdElement = asGetById('deviceUniqueId');
        if (deviceUniqueIdElement) {
            deviceUniqueIdElement.textContent = deviceId;
        }
    }
    
    function generateDeviceId() {
        var timestamp = Date.now().toString(36);
        var randomPart = Math.random().toString(36).substring(2, 15);
        return timestamp + '-' + randomPart;
    }
    
    function getDeviceInfo() {
        // 获取设备信息
        var deviceInfo = {
            name: '',
            browser: '',
            os: '',
            platform: navigator.platform,
            userAgent: navigator.userAgent
        };
        
        // 检测操作系统
        var userAgent = navigator.userAgent.toLowerCase();
        if (userAgent.includes('windows')) {
            deviceInfo.os = 'Windows';
            deviceInfo.name = 'Windows PC';
        } else if (userAgent.includes('macintosh')) {
            deviceInfo.os = 'macOS';
            deviceInfo.name = 'Mac';
        } else if (userAgent.includes('iphone') || userAgent.includes('ipad')) {
            deviceInfo.os = 'iOS';
            if (userAgent.includes('iphone')) {
                deviceInfo.name = 'iPhone';
            } else {
                deviceInfo.name = 'iPad';
            }
        } else if (userAgent.includes('android')) {
            deviceInfo.os = 'Android';
            deviceInfo.name = 'Android Device';
        } else {
            deviceInfo.os = 'Unknown';
            deviceInfo.name = 'Unknown Device';
        }
        
        // 检测浏览器
        if (userAgent.includes('chrome') && !userAgent.includes('edg')) {
            deviceInfo.browser = 'Chrome';
        } else if (userAgent.includes('firefox')) {
            deviceInfo.browser = 'Firefox';
        } else if (userAgent.includes('safari') && !userAgent.includes('chrome')) {
            deviceInfo.browser = 'Safari';
        } else if (userAgent.includes('edg')) {
            deviceInfo.browser = 'Edge';
        } else if (userAgent.includes('opera') || userAgent.includes('opr')) {
            deviceInfo.browser = 'Opera';
        } else {
            deviceInfo.browser = 'Unknown';
        }
        
        return deviceInfo;
    }
    
    function loadDeviceInfo() {
        var deviceInfo = getDeviceInfo();
        var devicesList = asGetById('devicesList');
        
        if (devicesList) {
            // 清空现有设备列表
            devicesList.innerHTML = '';
            
            // 创建当前设备项
            var currentDeviceItem = document.createElement('div');
            currentDeviceItem.className = 'device-item current';
            currentDeviceItem.innerHTML = `
                <div class="device-icon">
                    <i class="fas ${deviceInfo.os === 'Windows' || deviceInfo.os === 'macOS' ? 'fa-laptop' : 'fa-mobile-alt'}"></i>
                </div>
                <div class="device-info">
                    <div class="device-name">${deviceInfo.name}</div>
                    <div class="device-browser">${deviceInfo.browser} 浏览器</div>
                    <div class="device-time">当前会话</div>
                    <div class="device-location">未知位置</div>
                </div>
                <div class="device-status">
                    <span class="status-badge current">当前设备</span>
                </div>
            `;
            
            devicesList.appendChild(currentDeviceItem);
        }
    }
    
    function loadLoginHistory() {
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var user = users.find(function(u) {
            return u.username === currentUser.username;
        });
        
        var loginHistoryElement = asGetById('loginHistory');
        if (loginHistoryElement) {
            // 清空现有登录历史
            loginHistoryElement.innerHTML = '';
            
            if (user && user.loginHistory && user.loginHistory.length > 0) {
                user.loginHistory.forEach(function(record, index) {
                    var historyItem = document.createElement('div');
                    historyItem.className = 'two-factor-item history-item';
                    
                    // 格式化时间
                    var loginTime = new Date(record.timestamp);
                    var formattedTime = loginTime.toLocaleString('zh-CN', {
                        year: 'numeric',
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit'
                    });
                    
                    // 确定设备图标
                    var deviceIcon = 'fa-desktop';
                    if (record.device.includes('iPhone') || record.device.includes('iPad') || record.device.includes('Android')) {
                        deviceIcon = 'fa-mobile-alt';
                    }
                    
                    // 确定状态
                    var statusClass = index === 0 ? 'current' : '';
                    var statusText = index === 0 ? '当前设备' : '已登录';
                    var statusIcon = index === 0 ? 'fa-check-circle' : 'fa-times-circle';
                    
                    historyItem.innerHTML = `
                        <div class="two-factor-info">
                            <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 5px;">
                                <i class="fas ${deviceIcon}" style="color: #3498db; font-size: 18px;"></i>
                                <div>
                                    <h4 style="margin: 0;">${record.device}</h4>
                                </div>
                            </div>
                            <p style="margin: 0; font-size: 13px; color: #666;">${formattedTime} · ${record.location}</p>
                        </div>
                        <div class="history-actions">
                            <button class="action-btn small danger delete-history-btn" data-index="${index}">
                                <i class="fas fa-trash-alt"></i>
                                删除
                            </button>
                            <div class="history-status ${statusClass}">
                                <i class="fas ${statusIcon}"></i>
                                ${statusText}
                            </div>
                        </div>
                    `;
                    
                    loginHistoryElement.appendChild(historyItem);
                });
                
                // 添加删除按钮点击事件
                asQueryAll('.delete-history-btn').forEach(function(button) {
                    button.addEventListener('click', function() {
                        var index = parseInt(this.getAttribute('data-index'));
                        deleteLoginHistory(index);
                    });
                });
            } else {
                // 显示无登录历史提示
                var noHistoryItem = document.createElement('div');
                noHistoryItem.className = 'two-factor-item history-item';
                noHistoryItem.innerHTML = `
                    <div class="two-factor-info" style="flex: 1;">
                        <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 5px;">
                            <i class="fas fa-history" style="color: #999; font-size: 18px;"></i>
                            <div>
                                <h4 style="margin: 0;">无登录历史</h4>
                            </div>
                        </div>
                        <p style="margin: 0; font-size: 13px; color: #666;">暂无登录记录</p>
                    </div>
                `;
                
                loginHistoryElement.appendChild(noHistoryItem);
            }
        }
        
        // 绑定清除所有按钮点击事件
        var clearAllBtn = asGetById('clearAllLoginHistory');
        if (clearAllBtn) {
            clearAllBtn.addEventListener('click', function() {
                clearAllLoginHistory();
            });
        }
    }
    
    function deleteLoginHistory(index) {
        // 显示确认弹窗
        var modal = document.createElement('div');
        modal.className = 'custom-alert';
        modal.style.display = 'flex';
        modal.innerHTML = `
            <div class="alert-content" style="max-width: 400px;">
                <div class="alert-icon" style="color: #f39c12;">
                    <i class="fas fa-exclamation-triangle"></i>
                </div>
                <h3>确认删除</h3>
                <p style="color: #666; margin: 15px 0;">您确认要删除该条记录吗？删除后将无法恢复。</p>
                <div class="modal-buttons">
                    <button class="alert-confirm" id="deleteCancel" style="background-color: #95a5a6;">取消</button>
                    <button class="alert-confirm" id="deleteConfirm" style="background-color: #e74c3c;">确认删除</button>
                </div>
            </div>
        `;
        asAppendLayer(modal);
        
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
        
        // 点击取消按钮
        asGetById('deleteCancel').addEventListener('click', function() {
            modal.classList.remove('show');
            setTimeout(function() {
                asRemoveNode(modal);
            }, 300);
        });
        
        // 点击确认删除按钮
        asGetById('deleteConfirm').addEventListener('click', function() {
            var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
            var user = users.find(function(u) {
                return u.username === currentUser.username;
            });
            
            if (user && user.loginHistory && user.loginHistory.length > index) {
                // 从登录历史中删除指定记录
                user.loginHistory.splice(index, 1);
                
                // 保存更新后的用户信息
                var userIndex = users.findIndex(function(u) {
                    return u.username === currentUser.username;
                });
                if (userIndex !== -1) {
                    users[userIndex] = user;
                    localStorage.setItem('registeredUsers', JSON.stringify(users));
                }
                
                // 重新加载登录历史
                loadLoginHistory();
                
                showAlert('登录记录已删除');
            }
            
            modal.classList.remove('show');
            setTimeout(function() {
                asRemoveNode(modal);
            }, 300);
        });
    }
    
    function clearAllLoginHistory() {
        // 显示确认弹窗
        var modal = document.createElement('div');
        modal.className = 'custom-alert';
        modal.style.display = 'flex';
        modal.innerHTML = `
            <div class="alert-content" style="max-width: 400px;">
                <div class="alert-icon" style="color: #e74c3c;">
                    <i class="fas fa-trash-alt"></i>
                </div>
                <h3>确认删除</h3>
                <p style="color: #666; margin: 15px 0;">您确认要删除所有登录历史记录吗？删除后将无法恢复。</p>
                <div class="modal-buttons">
                    <button class="alert-confirm" id="clearAllCancel" style="background-color: #95a5a6;">取消</button>
                    <button class="alert-confirm" id="clearAllConfirm" style="background-color: #e74c3c;">确认删除</button>
                </div>
            </div>
        `;
        asAppendLayer(modal);
        
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
        
        // 点击取消按钮
        asGetById('clearAllCancel').addEventListener('click', function() {
            modal.classList.remove('show');
            setTimeout(function() {
                asRemoveNode(modal);
            }, 300);
        });
        
        // 点击确认删除按钮
        asGetById('clearAllConfirm').addEventListener('click', function() {
            var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
            var user = users.find(function(u) {
                return u.username === currentUser.username;
            });
            
            if (user) {
                // 清空所有登录历史
                user.loginHistory = [];
                
                // 保存更新后的用户信息
                var userIndex = users.findIndex(function(u) {
                    return u.username === currentUser.username;
                });
                if (userIndex !== -1) {
                    users[userIndex] = user;
                    localStorage.setItem('registeredUsers', JSON.stringify(users));
                }
                
                // 重新加载登录历史
                loadLoginHistory();
                
                showAlert('所有登录记录已删除');
            }
            
            modal.classList.remove('show');
            setTimeout(function() {
                asRemoveNode(modal);
            }, 300);
        });
    }
    
    function loadUserSettings() {
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var user = users.find(function(u) {
            return u.username === currentUser.username;
        });
        
        var userProfile = user && user.userProfile ? user.userProfile : {};
        
        var darkMode = SettingsManager.get('darkMode');
        if (darkMode) {
            document.body.classList.add('dark-mode');
        } else {
            document.body.classList.remove('dark-mode');
        }
        
        if (userProfile.bio) {
            asGetById('accountBio').value = userProfile.bio;
            updateBioCount();
        }
        
        if (userProfile.customAvatar) {
            var customAvatarOption = asGetById('customAvatarOption');
            if (customAvatarOption) {
                customAvatarOption.style.backgroundImage = 'url(' + userProfile.customAvatar + ')';
                customAvatarOption.style.backgroundSize = 'cover';
                customAvatarOption.style.backgroundPosition = 'center';
                customAvatarOption.innerHTML = '';
            }
            updateAvatar('custom');
        } else if (userProfile.avatar) {
            updateAvatar(userProfile.avatar);
        }
        
        if (userProfile.theme) {
            setTheme(userProfile.theme);
        }
        
        updateThemeDisplay();
        
        var savedLanguage = SettingsManager.get('language');
        if (savedLanguage) {
            asGetById('languageSelect').value = savedLanguage;
        } else if (userProfile.language) {
            asGetById('languageSelect').value = userProfile.language;
        }
        
        if (userProfile.publicProfile !== undefined) {
            asGetById('publicProfile').checked = userProfile.publicProfile;
        }
        
        if (userProfile.showOnlineStatus !== undefined) {
            asGetById('showOnlineStatus').checked = userProfile.showOnlineStatus;
        }
        
        if (userProfile.allowFriendRequests !== undefined) {
            asGetById('allowFriendRequests').checked = userProfile.allowFriendRequests;
        }
        
        if (userProfile.strangerMessages !== undefined) {
            asGetById('strangerMessages').checked = userProfile.strangerMessages;
        }
        
        if (userProfile.readReceipts !== undefined) {
            asGetById('readReceipts').checked = userProfile.readReceipts;
        }
        
        if (userProfile.systemNotifications !== undefined) {
            asGetById('systemNotifications').checked = userProfile.systemNotifications;
        }
        
        if (userProfile.gameNotifications !== undefined) {
            asGetById('gameNotifications').checked = userProfile.gameNotifications;
        }
        
        if (userProfile.activityNotifications !== undefined) {
            asGetById('activityNotifications').checked = userProfile.activityNotifications;
        }
        
        if (userProfile.marketingNotifications !== undefined) {
            asGetById('marketingNotifications').checked = userProfile.marketingNotifications;
        }
        
        if (userProfile.notificationVolume !== undefined) {
            asGetById('notificationVolume').value = userProfile.notificationVolume;
            asGetById('notificationVolume').nextElementSibling.textContent = userProfile.notificationVolume + '%';
        }
        
        if (userProfile.messageVolume !== undefined) {
            asGetById('messageVolume').value = userProfile.messageVolume;
            asGetById('messageVolume').nextElementSibling.textContent = userProfile.messageVolume + '%';
        }
        
        if (userProfile.gpuAcceleration !== undefined) {
            asGetById('gpuAcceleration').checked = userProfile.gpuAcceleration;
        }
        
        if (userProfile.hideUiEnabled !== undefined) {
            asGetById('hideUiEnabled').checked = userProfile.hideUiEnabled;
        }
        
        if (userProfile.aboutLauncherEnabled !== undefined) {
            asGetById('aboutLauncherEnabled').checked = userProfile.aboutLauncherEnabled;
        }
        
        if (userProfile.pageClockEnabled !== undefined) {
            asGetById('pageClockEnabled').checked = userProfile.pageClockEnabled;
        }
        
        if (userProfile.pageClockTimedStart !== undefined) {
            asGetById('pageClockTimedStart').checked = userProfile.pageClockTimedStart;
        }
        
        if (userProfile.timedStartMinutes !== undefined) {
            asGetById('timedStartMinutes').value = userProfile.timedStartMinutes;
        }
        
        if (userProfile.timedStartSeconds !== undefined) {
            asGetById('timedStartSeconds').value = userProfile.timedStartSeconds;
        }
        
        if (userProfile.guideEnabled !== undefined) {
            asGetById('guideEnabled').checked = userProfile.guideEnabled;
        }
        
        if (userProfile.uiScaleEnabled !== undefined) {
            asGetById('uiScaleEnabled').checked = userProfile.uiScaleEnabled;
        }
        
        if (userProfile.showComponentInfo !== undefined) {
            asGetById('showComponentInfo').checked = userProfile.showComponentInfo;
        }
        
        updatePageClockToggleState();
        updatePageClockSubFeaturesVisibility();
        
        // 应用GPU加速设置
        applyGpuAcceleration();
        
        // 加载背景设置
        if (userProfile.background) {
            var backgroundSettings = userProfile.background;
            
            // 更新表单
            asGetById('backgroundFit').value = backgroundSettings.fit || 'cover';
            asGetById('backgroundOpacity').value = backgroundSettings.opacity || 1;
            asGetById('opacityValue').textContent = Math.round((backgroundSettings.opacity || 1) * 100) + '%';
            asGetById('backgroundBlur').value = backgroundSettings.blur || 0;
            asGetById('blurValue').textContent = (backgroundSettings.blur || 0) + 'px';
            
            // 更新预览
            if (backgroundSettings.image) {
                var preview = asGetById('backgroundPreview');
                preview.innerHTML = '';
                preview.style.backgroundImage = 'url(' + backgroundSettings.image + ')';
                preview.style.backgroundSize = backgroundSettings.fit || 'cover';
                preview.style.backgroundPosition = 'center';
            }
            
            // 如非 IndexedDB 背景图片，这里不做处理（由 loadBackgroundSettings 处理）
            if (!backgroundSettings.useIndexedDB) {
                applyBackgroundToPage(backgroundSettings);
                localStorage.setItem('customBackground', JSON.stringify(backgroundSettings));
            }
        }
        
        updateEnhancedFeaturesToggleState();
    }
    
    function applyGpuAcceleration() {
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var user = users.find(function(u) {
            return u.username === currentUser.username;
        });
        
        var gpuAcceleration = user && user.userProfile && user.userProfile.gpuAcceleration;
        
        if (gpuAcceleration) {
            // 启用GPU加速
            document.body.style.transform = 'translateZ(0)';
            document.body.style.willChange = 'transform';
            document.body.style.backfaceVisibility = 'hidden';
            
            // 添加CSS样式启用GPU加速
            var style = document.createElement('style');
            style.id = 'gpu-acceleration-style';
            style.textContent = `
                * {
                    transform: translateZ(0);
                    will-change: transform;
                    backface-visibility: hidden;
                }
                
                .settings-container {
                    transform: translateZ(0);
                }
                
                .section-card {
                    transform: translateZ(0);
                }
                
                .menu-item {
                    transform: translateZ(0);
                }
            `;
            
            var existingStyle = asGetById('gpu-acceleration-style');
            if (existingStyle) {
                existingStyle.remove();
            }
            document.head.appendChild(style);
        } else {
            // 禁用GPU加速
            document.body.style.transform = '';
            document.body.style.willChange = '';
            document.body.style.backfaceVisibility = '';
            
            var existingStyle = asGetById('gpu-acceleration-style');
            if (existingStyle) {
                existingStyle.remove();
            }
        }
    }
    

    
    function resetAllSettings() {
        var defaultProfile = {
            avatar: 'user',
            bio: '',
            publicProfile: true,
            showOnlineStatus: true,
            allowFriendRequests: true,
            strangerMessages: false,
            readReceipts: true,
            systemNotifications: true,
            gameNotifications: true,
            activityNotifications: true,
            marketingNotifications: false,
            notificationVolume: 80,
            messageVolume: 80,
            language: 'zh',
            theme: 'auto'
        };
        
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });
        
        if (userIndex !== -1) {
            users[userIndex].userProfile = defaultProfile;
            localStorage.setItem('registeredUsers', JSON.stringify(users));
        }
        
        SettingsManager.set('darkMode', false);
        SettingsManager.set('language', 'zh');
        
        showAlert('所有设置已重置');
        
        setTimeout(function() {
            location.reload();
        }, 500);
    }
    
    function exportUserData() {
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var user = users.find(function(u) {
            return u.username === currentUser.username;
        });
        
        if (user) {
            // 收集所有用户数据
            var userData = {
                // 基本信息
                username: user.username,
                userId: user.userId,
                createdAt: user.createdAt,
                lastLogin: user.lastLogin || null,
                
                // 用户个人资料
                userProfile: user.userProfile || {
                    bio: '',
                    publicProfile: true,
                    showOnlineStatus: true,
                    allowFriendRequests: true,
                    strangerMessages: false,
                    readReceipts: true,
                    systemNotifications: true,
                    gameNotifications: true,
                    activityNotifications: true,
                    marketingNotifications: false,
                    notificationVolume: 80,
                    messageVolume: 80,
                    language: 'zh',
                    theme: 'auto'
                },
                
                // 游戏数据
                gameData: user.gameData || {},
                
                // 登录历史
                loginHistory: user.loginHistory || [],
                
                // 设备管理
                devices: user.devices || [],
                
                // 社交数据
                friends: user.friends || [],
                friendRequests: user.friendRequests || [],
                
                // 通知设置
                notificationSettings: user.notificationSettings || {
                    systemNotifications: true,
                    gameNotifications: true,
                    activityNotifications: true,
                    marketingNotifications: false
                },
                
                // 安全设置
                securitySettings: user.securitySettings || {
                    twoFactorAuth: false,
                    loginAlerts: true,
                    sessionManagement: []
                },
                
                // 导出时间
                exportedAt: new Date().toISOString()
            };
            
            // 收集本地存储中的其他相关数据
            var additionalData = {
                currentUserAvatar: localStorage.getItem('currentUserAvatar') || null,
                customBackground: localStorage.getItem('customBackground') || null
            };
            
            // 将额外数据添加到导出数据中
            userData.additionalData = additionalData;
            
            var dataStr = JSON.stringify(userData, null, 2);
            var blob = new Blob([dataStr], { type: 'application/json' });
            var url = URL.createObjectURL(blob);
            
            var a = document.createElement('a');
            a.href = url;
            a.download = 'user_data_' + user.username + '_' + new Date().toISOString().split('T')[0] + '.json';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            
            showAlert('数据导出成功');
        }
    }
    
    function importUserData(importedData) {
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(u) {
            return u.username === currentUser.username;
        });
        
        if (userIndex !== -1) {
            var user = users[userIndex];
            
            // 导入基本信息
            if (importedData.lastLogin) {
                user.lastLogin = importedData.lastLogin;
            }
            
            // 导入用户个人资料
            if (importedData.userProfile) {
                user.userProfile = importedData.userProfile;
            }
            
            // 导入游戏数据
            if (importedData.gameData) {
                user.gameData = importedData.gameData;
            }
            
            // 导入登录历史
            if (importedData.loginHistory) {
                user.loginHistory = importedData.loginHistory;
            }
            
            // 导入设备管理
            if (importedData.devices) {
                user.devices = importedData.devices;
            }
            
            // 导入社交数据
            if (importedData.friends) {
                user.friends = importedData.friends;
            }
            if (importedData.friendRequests) {
                user.friendRequests = importedData.friendRequests;
            }
            
            // 导入通知设置
            if (importedData.notificationSettings) {
                user.notificationSettings = importedData.notificationSettings;
            }
            
            // 导入安全设置
            if (importedData.securitySettings) {
                user.securitySettings = importedData.securitySettings;
            }
            
            // 导入额外数据
            if (importedData.additionalData) {
                if (importedData.additionalData.currentUserAvatar) {
                    localStorage.setItem('currentUserAvatar', importedData.additionalData.currentUserAvatar);
                }
                if (importedData.additionalData.customBackground) {
                    localStorage.setItem('customBackground', importedData.additionalData.customBackground);
                }
            }
            
            // 保存更新后的用户数据
            users[userIndex] = user;
            localStorage.setItem('registeredUsers', JSON.stringify(users));
            
            showAlert('数据导入成功');
            
            // 刷新页面以应用更改
            setTimeout(function() {
                location.reload();
            }, 1500);
        }
    }
    
    function deleteAccount() {
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });
        
        if (userIndex !== -1) {
            // 标记用户为注销状态，并设置注销时间
            users[userIndex].isDeleting = true;
            users[userIndex].deleteRequestTime = new Date().getTime();
            localStorage.setItem('registeredUsers', JSON.stringify(users));
        }
        
        localStorage.removeItem('currentUser');
        localStorage.removeItem('rememberMe');
        localStorage.removeItem('savedUsername');
        localStorage.removeItem('savedPassword');
        localStorage.removeItem('autoLogin');
        localStorage.removeItem('currentUserAvatar');
        localStorage.removeItem('customBackground');
        localStorage.removeItem('skipSecurityVerify');
        localStorage.removeItem('skipSecurityVerifyExpire');
        
        // 显示账户注销成功弹窗
        showDeleteSuccessModal();
    }

    // 显示账户注销成功弹窗
    function showDeleteSuccessModal() {
        var modal = document.createElement('div');
        modal.className = 'custom-alert';
        modal.style.display = 'flex';
        modal.innerHTML = `
            <div class="alert-content" style="max-width: 400px;">
                <div class="alert-icon" style="color: #4CAF50;">
                    <i class="fas fa-check-circle"></i>
                </div>
                <h3>账户注销成功</h3>
                <p style="color: #666; margin: 15px 0;">您有七天时间的等待期以便账户彻底完成注销，在此期间内任意一次登录都将视为取消注销操作。</p>
                <div class="modal-buttons">
                    <button class="alert-confirm" id="deleteSuccessConfirm">确定</button>
                </div>
            </div>
        `;
        asAppendLayer(modal);
        
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
        
        // 点击确定按钮后跳转到登录页
        asGetById('deleteSuccessConfirm').addEventListener('click', function() {
            modal.classList.remove('show');
            setTimeout(function() {
                asRemoveNode(modal);
                document.body.classList.add('page-transition-out');
                setTimeout(function() {
                    window.location.href = asIndexHref();
                }, 500);
            }, 300);
        });
    }
    
    function handleLogout() {
        // 获取当前用户信息
        var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
        var username = currentUser.username;
        
        // 更新登录历史状态
        if (username) {
            var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
            var user = users.find(function(u) {
                return u.username === username;
            });
            
            if (user && user.loginHistory && user.loginHistory.length > 0) {
                // 更新最新的登录记录状态为"已退出"
                user.loginHistory[0].status = '已退出';
                
                // 保存更新后的用户信息
                var userIndex = users.findIndex(function(u) {
                    return u.username === username;
                });
                if (userIndex !== -1) {
                    users[userIndex] = user;
                    localStorage.setItem('registeredUsers', JSON.stringify(users));
                }
            }
        }
        
        localStorage.removeItem('currentUser');
        localStorage.removeItem('rememberMe');
        localStorage.removeItem('savedUsername');
        localStorage.removeItem('savedPassword');
        localStorage.removeItem('autoLogin');
        localStorage.removeItem('currentUserAvatar');
        localStorage.removeItem('customBackground');
        localStorage.removeItem('skipSecurityVerify');
        localStorage.removeItem('skipSecurityVerifyExpire');
        
        showAlert('已退出登录');
        
        setTimeout(function() {
            document.body.classList.add('page-transition-out');
            setTimeout(function() {
                window.location.href = asIndexHref();
            }, 500);
        }, 1000);
    }
    
    // 自定义背景功能
    function handleBackgroundUpload(event) {
        var file = event.target.files[0];
        
        if (!file) {
            return;
        }
        
        var maxSize = 20 * 1024 * 1024; // 20MB
        var warningSize = 5 * 1024 * 1024; // 5MB
        
        var supportedTypes = [
            'image/jpeg', 'image/jpg', 'image/png', 'image/gif', 
            'image/webp', 'image/bmp', 'image/x-icon'
        ];
        
        if (file.size > maxSize) {
            showAlert('背景图片文件大小不能超过20MB');
            event.target.value = '';
            return;
        }
        
        if (!file.type.match('image.*')) {
            showAlert('请选择图片文件');
            event.target.value = '';
            return;
        }
        
        if (file.type && supportedTypes.indexOf(file.type) === -1) {
            showAlert('不支持的图片格式，请使用 JPG、PNG、GIF、WebP 或 BMP 格式');
            event.target.value = '';
            return;
        }
        
        if (file.size > warningSize) {
            showConfirm('您正在上传的图片文件已大于5MB，继续使用会出现页面背景加载不及时的问题，是否继续操作？', function(confirm) {
                if (confirm) {
                    processBackgroundUpload(file, event);
                } else {
                    event.target.value = '';
                }
            });
        } else {
            processBackgroundUpload(file, event);
        }
    }
    
    function processBackgroundUpload(file, event) {
        var preview = asGetById('backgroundPreview');
        preview.innerHTML = '<div class="preview-loading"><i class="fas fa-spinner fa-spin"></i><span>处理中...</span></div>';
        
        var reader = new FileReader();
        var timeoutId = null;
        var isDone = false;
        
        timeoutId = setTimeout(function() {
            if (!isDone) {
                isDone = true;
                reader.abort();
                console.error('图片处理超时');
                showAlert('图片处理超时，请尝试使用较小的图片');
                event.target.value = '';
                preview.innerHTML = '<div class="preview-placeholder"><i class="fas fa-image"></i><span>预览</span></div>';
            }
        }, 30000);
        
        reader.onload = function(e) {
            if (isDone) return;
            isDone = true;
            clearTimeout(timeoutId);
            
            try {
                var base64 = e.target.result;
                
                preview.innerHTML = '';
                
                var img = new Image();
                img.onerror = function() {
                    console.error('图片格式无效，无法解码');
                    showAlert('图片格式无效或已损坏，请尝试其他图片');
                    event.target.value = '';
                    preview.innerHTML = '<div class="preview-placeholder"><i class="fas fa-image"></i><span>预览</span></div>';
                };
                
                img.onload = function() {
                    preview.style.backgroundImage = 'url(' + base64 + ')';
                    preview.style.backgroundSize = 'cover';
                    preview.style.backgroundPosition = 'center';
                    window.tempBackground = base64;
                    
                    // 显示背景详情区域
                    showBackgroundDetails();
                };
                
                img.src = base64;
            } catch (e) {
                console.error('图片处理失败:', e);
                showAlert('图片处理失败，请重试');
                event.target.value = '';
                preview.innerHTML = '<div class="preview-placeholder"><i class="fas fa-image"></i><span>预览</span></div>';
            }
        };
        
        reader.onerror = function() {
            if (isDone) return;
            isDone = true;
            clearTimeout(timeoutId);
            showAlert('背景图片上传失败，请重试');
            event.target.value = '';
            preview.innerHTML = '<div class="preview-placeholder"><i class="fas fa-image"></i><span>预览</span></div>';
        };
        
        reader.onabort = function() {
            if (isDone) return;
            isDone = true;
            clearTimeout(timeoutId);
        };
        
        reader.readAsDataURL(file);
    }
    
    function showConfirm(message, callback) {
        var confirmBox = document.createElement('div');
        confirmBox.className = 'custom-confirm';
        confirmBox.innerHTML = `
            <div class="confirm-content">
                <div class="confirm-icon"><i class="fas fa-exclamation-circle"></i></div>
                <div class="confirm-message">${message}</div>
                <div class="confirm-buttons">
                    <button class="confirm-btn cancel">取消</button>
                    <button class="confirm-btn confirm">确定</button>
                </div>
            </div>
        `;
        
        asAppendLayer(confirmBox);
        
        // 添加动画
        setTimeout(function() {
            confirmBox.classList.add('show');
        }, 10);
        
        // 绑定按钮事件
        confirmBox.querySelector('.cancel').addEventListener('click', function() {
            confirmBox.classList.remove('show');
            setTimeout(function() {
                asRemoveNode(confirmBox);
                callback(false);
            }, 300);
        });
        
        confirmBox.querySelector('.confirm').addEventListener('click', function() {
            confirmBox.classList.remove('show');
            setTimeout(function() {
                asRemoveNode(confirmBox);
                callback(true);
            }, 300);
        });
    }
    
    function saveBackgroundSettings() {
        var backgroundImage = window.tempBackground;
        var fit = asGetById('backgroundFit').value;
        var opacity = parseFloat(asGetById('backgroundOpacity').value);
        var blur = parseInt(asGetById('backgroundBlur').value);
        
        if (!backgroundImage) {
            showAlert('请先上传背景图片');
            return;
        }
        
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });
        
        if (userIndex === -1) {
            showAlert('用户未找到');
            return;
        }
        
        var userId = users[userIndex].userId || currentUser.username;
        
        // 显示加载状态
        var preview = asGetById('backgroundPreview');
        var originalContent = preview.innerHTML;
        preview.innerHTML = '<div class="preview-loading"><i class="fas fa-spinner fa-spin"></i><span>保存中...</span></div>';
        
        // 存储背景图片到IndexedDB
        storeBackgroundInIndexedDB(backgroundImage, userId).then(function() {
            // 只保存设置信息到localStorage，不保存图片本身
            // 其他页面会通过IndexedDB来读取图片数据
            var backgroundSettings = {
                fit: fit,
                opacity: opacity,
                blur: blur,
                useIndexedDB: true
            };
            
            try {
                // 保存到用户配置
                if (!users[userIndex].userProfile) {
                    users[userIndex].userProfile = {};
                }
                users[userIndex].userProfile.background = backgroundSettings;
                localStorage.setItem('registeredUsers', JSON.stringify(users));
                
                // 保存到localStorage供其他页面使用
                localStorage.setItem('customBackground', JSON.stringify(backgroundSettings));
                
                // 应用到当前页面
                applyBackgroundToPage({
                    image: backgroundImage,
                    fit: fit,
                    opacity: opacity,
                    blur: blur
                });
                
                // 恢复预览
                preview.innerHTML = originalContent;
                
                showAlert('背景设置已保存');
            } catch (e) {
                console.error('保存背景设置失败:', e);
                preview.innerHTML = originalContent;
                showAlert('保存背景设置失败，请重试');
            }
        }).catch(function(error) {
            console.error('存储背景图片失败:', error);
            preview.innerHTML = originalContent;
            showAlert('存储背景图片失败，请重试');
        });
    }
    
    function resetBackgroundSettings() {
        // 清除临时变量
        window.tempBackground = null;
        
        // 重置表单
        asGetById('backgroundUpload').value = '';
        asGetById('backgroundFit').value = 'cover';
        asGetById('backgroundOpacity').value = 1;
        asGetById('opacityValue').textContent = '100%';
        asGetById('backgroundBlur').value = 0;
        asGetById('blurValue').textContent = '0px';
        
        // 重置预览
        var preview = asGetById('backgroundPreview');
        preview.innerHTML = '<div class="preview-placeholder"><i class="fas fa-image"></i><span>预览</span></div>';
        
        // 从用户配置中移除
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });
        
        if (userIndex !== -1) {
            var userId = users[userIndex].userId || currentUser.username;
            
            // 从IndexedDB中删除背景图片
            deleteBackgroundFromIndexedDB(userId).then(function() {
                console.log('背景图片已从IndexedDB中删除');
            }).catch(function(error) {
                console.error('从IndexedDB中删除背景图片失败:', error);
            });
            
            if (users[userIndex].userProfile) {
                delete users[userIndex].userProfile.background;
                localStorage.setItem('registeredUsers', JSON.stringify(users));
            }
        }
        
        // 从localStorage中移除
        localStorage.removeItem('customBackground');
        
        // 移除背景
        removeBackgroundFromPage();
        
        // 隐藏背景详情区域
        hideBackgroundDetails();
        
        showAlert('背景设置已重置');
    }
    
    function showBackgroundDetails() {
        var details = asGetById('backgroundDetails');
        if (details) {
            details.classList.add('show');
        }
    }
    
    function hideBackgroundDetails() {
        var details = asGetById('backgroundDetails');
        if (details) {
            details.classList.remove('show');
        }
    }
    
    function applyBackgroundToPage(backgroundSettings) {
        if (isAsEmbedded()) {
            try {
                if (typeof window.applyBackgroundStyle === 'function') {
                    if (backgroundSettings && backgroundSettings.image) {
                        window.applyBackgroundStyle({
                            image: backgroundSettings.image,
                            fit: backgroundSettings.fit || 'cover',
                            opacity: typeof backgroundSettings.opacity === 'number' ? backgroundSettings.opacity : 1,
                            blur: typeof backgroundSettings.blur === 'number' ? backgroundSettings.blur : 0
                        });
                    } else {
                        window.applyBackgroundStyle(null);
                    }
                }
            } catch (e) {}
            return;
        }
        // 移除现有的背景样式
        removeBackgroundFromPage();
        
        // 如果没有背景设置，确保显示默认背景并返回
        if (!backgroundSettings) {
            resetToDefaultBackground();
            return;
        }
        
        // 创建新的背景样式
        var style = document.createElement('style');
        style.id = 'custom-background-style';
        
        var backgroundImage = backgroundSettings.image;
        var fit = backgroundSettings.fit;
        var opacity = backgroundSettings.opacity;
        var blur = backgroundSettings.blur;
        
        // 根据当前页面位置调整图片路径
        var currentPath = window.location.pathname;
        var imageUrl = backgroundImage;
        
        // 如果图片路径是相对路径且不是绝对URL，也不是data URL，根据页面位置调整
        if (backgroundImage && 
            !backgroundImage.startsWith('http://') && 
            !backgroundImage.startsWith('https://') && 
            !backgroundImage.startsWith('/') && 
            !backgroundImage.startsWith('data:')) {
            if (currentPath.includes('/html/')) {
                imageUrl = '../' + backgroundImage;
            }
        }
        
        var isDarkMode = document.body.classList.contains('dark-mode');
        var mainBg = isDarkMode ? 'rgba(20, 20, 30, 0)' : 'rgba(255, 255, 255, 0)';
        
        if (fit === 'content') {
            style.textContent = `
                .settings-content, .content-container, .main-content {
                    position: relative;
                }
                
                .settings-content::before, .content-container::before, .main-content::before {
                    content: '';
                    position: absolute;
                    top: 0;
                    left: 0;
                    width: 100%;
                    height: 100%;
                    background-image: url('${imageUrl}');
                    background-size: cover;
                    background-position: center;
                    background-repeat: no-repeat;
                    opacity: ${opacity};
                    filter: blur(${blur}px);
                    z-index: -1;
                }
                
                .settings-main {
                    background: ${mainBg} !important;
                }
            `;
        } else {
            style.textContent = `
                body::before {
                    content: '';
                    position: fixed;
                    top: 0;
                    left: 0;
                    width: 100%;
                    height: 100%;
                    background-image: url('${imageUrl}');
                    background-size: ${fit};
                    background-position: center;
                    background-repeat: ${fit === 'repeat' ? 'repeat' : 'no-repeat'};
                    opacity: ${opacity};
                    filter: blur(${blur}px);
                    z-index: -1;
                }
                
                .settings-main {
                    background: ${mainBg} !important;
                }
            `;
        }
        
        document.head.appendChild(style);
    }
    
    function resetToDefaultBackground() {
        if (isAsEmbedded()) {
            try {
                if (typeof window.applyBackgroundStyle === 'function') {
                    window.applyBackgroundStyle(null);
                }
            } catch (e) {}
            return;
        }
        var userDefaultBg = localStorage.getItem('defaultBackgroundGradient');
        var gradient = 'radial-gradient(ellipse at 10% 10%, rgba(212, 93, 121, 0.12) 0%, transparent 40%), radial-gradient(ellipse at 90% 90%, rgba(102, 126, 234, 0.1) 0%, transparent 40%), radial-gradient(ellipse at 50% 80%, rgba(230, 126, 138, 0.06) 0%, transparent 50%), linear-gradient(135deg, #fdf2f8 0%, #fae8ff 25%, #f5f3ff 50%, #eff6ff 75%, #f0fdfa 100%)';
        var isDynamic = false;
        var backgroundSize = '100% 100%';
        var animation = '';
        var hasParticles = false;
        var is3D = false;
        var bg3dId = '';

        if (userDefaultBg) {
            try {
                var parsedDefaultBg = JSON.parse(userDefaultBg);
                if (parsedDefaultBg && parsedDefaultBg.gradient) {
                    gradient = parsedDefaultBg.gradient;
                }
                if (parsedDefaultBg && parsedDefaultBg.isDynamic) {
                isDynamic = true;
                if (parsedDefaultBg.backgroundSize) {
                    backgroundSize = parsedDefaultBg.backgroundSize;
                }
                if (parsedDefaultBg.animation) {
                    animation = parsedDefaultBg.animation;
                }
            }
            if (parsedDefaultBg && parsedDefaultBg.particles) {
                hasParticles = true;
            }
            if (parsedDefaultBg && parsedDefaultBg.is3D) {
                is3D = true;
                if (parsedDefaultBg.backgroundId) {
                    bg3dId = parsedDefaultBg.backgroundId;
                }
            }
            } catch (e) {
                console.warn('解析用户默认背景失败:', e);
            }
        }
        
        removeBackgroundFromPage();
        
        var defaultBgGradientRaw = localStorage.getItem('defaultBackgroundGradient');
        console.log('DEBUG - defaultBackgroundGradient raw:', defaultBgGradientRaw);
        console.log('DEBUG - resetToDefaultBackground:', {
            hasParticles: hasParticles,
            isDynamic: isDynamic,
            animation: animation,
            gradient: gradient ? 'set' : 'not set'
        });
        
        if (hasParticles) {
            var particlesContainer = document.createElement('div');
            particlesContainer.id = 'global-particles-container';
            particlesContainer.innerHTML = '<div class="particle p1"></div><div class="particle p2"></div><div class="particle p3"></div><div class="particle p4"></div><div class="particle p5"></div><div class="particle p6"></div>';
            document.body.appendChild(particlesContainer);
            console.log('DEBUG - particles container added to DOM');
        }

        if (is3D && typeof window.create3DBackground === 'function') {
            var spaceContainer = document.createElement('div');
            spaceContainer.id = 'global-3d-space-bg';
            spaceContainer.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;z-index:-1;pointer-events:none;overflow:hidden;';
            document.body.appendChild(spaceContainer);
            window.create3DBackground('global-3d-space-bg', bg3dId);
        }
        
        if (is3D) {
            document.body.style.background = 'transparent';
            document.body.style.backgroundSize = 'auto';
            document.body.style.backgroundPosition = 'initial';
            document.body.style.backgroundRepeat = 'initial';
            document.body.style.backgroundAttachment = 'initial';
        } else {
        document.body.style.background = gradient;
        document.body.style.backgroundSize = isDynamic ? backgroundSize : '100% 100%';
        document.body.style.backgroundPosition = isDynamic ? '0% 50%' : 'center';
        document.body.style.backgroundRepeat = 'no-repeat';
        document.body.style.backgroundAttachment = 'fixed';
        }
        
        if (isDynamic && animation) {
            document.body.style.animation = animation;
        } else {
            document.body.style.animation = '';
        }
        
        var style = document.createElement('style');
        style.id = 'custom-background-style';
        style.setAttribute('data-dynamic', isDynamic ? 'true' : 'false');
        
        style.textContent = `
            body::before {
                display: none !important;
            }
            ${is3D ? `
            body.dark-mode {
                background: transparent !important;
            }
            ` : `
            body.dark-mode {
                background: ${gradient} !important;
                background-size: ${isDynamic ? backgroundSize : '100% 100%'} !important;
                background-position: ${isDynamic ? '0% 50%' : 'center'} !important;
                background-repeat: no-repeat !important;
                background-attachment: fixed !important;
                ${isDynamic && animation ? 'animation: ' + animation + ' !important;' : ''}
            }
            `}
            
            .settings-content::before, .content-container::before, .main-content::before {
                display: none !important;
            }
            
            .settings-main {
                background: transparent !important;
            }
            
            #global-particles-container {
                position: fixed;
                top: 0;
                left: 0;
                right: 0;
                bottom: 0;
                pointer-events: none;
                overflow: hidden;
                z-index: 9998;
            }
            
            #global-particles-container .particle {
                position: absolute;
                background: rgba(255, 255, 255, 0.8);
                border-radius: 50%;
                animation: particleFloat linear infinite;
                box-shadow: 0 0 6px 2px rgba(255, 255, 255, 0.4);
            }
            
            #global-particles-container .particle.p1 {
                width: 6px;
                height: 6px;
                left: 20%;
                top: 30%;
                animation-duration: 4s;
                animation-delay: 0s;
            }
            
            #global-particles-container .particle.p2 {
                width: 8px;
                height: 8px;
                left: 60%;
                top: 20%;
                animation-duration: 5s;
                animation-delay: 1s;
            }
            
            #global-particles-container .particle.p3 {
                width: 5px;
                height: 5px;
                left: 80%;
                top: 50%;
                animation-duration: 3.5s;
                animation-delay: 0.5s;
            }
            
            #global-particles-container .particle.p4 {
                width: 6px;
                height: 6px;
                left: 10%;
                top: 70%;
                animation-duration: 4.5s;
                animation-delay: 1.5s;
            }
            
            #global-particles-container .particle.p5 {
                width: 6px;
                height: 6px;
                left: 40%;
                top: 80%;
                animation-duration: 3s;
                animation-delay: 0.8s;
            }
            
            #global-particles-container .particle.p6 {
                width: 5px;
                height: 5px;
                left: 70%;
                top: 60%;
                animation-duration: 5.5s;
                animation-delay: 2s;
            }
            
            @keyframes monthlyShift {
                0% {
                    background-position: 0% 50%;
                }
                50% {
                    background-position: 100% 50%;
                }
                100% {
                    background-position: 0% 50%;
                }
            }

            @keyframes januaryShift {
                0% { background-position: 0% 50%; }
                18% { background-position: 44% 18%; }
                36% { background-position: 100% 46%; }
                54% { background-position: 58% 86%; }
                72% { background-position: 16% 66%; }
                88% { background-position: 72% 34%; }
                100% { background-position: 0% 50%; }
            }
            
            @keyframes particleFloat {
                0% {
                    transform: translateY(0) translateX(0) scale(1);
                    opacity: 0;
                }
                10% {
                    opacity: 1;
                }
                90% {
                    opacity: 1;
                }
                100% {
                    transform: translateY(-60px) translateX(15px) scale(0.5);
                    opacity: 0;
                }
            }
        `;
        
        document.head.appendChild(style);
    }
    
    function removeBackgroundFromPage() {
        if (isAsEmbedded()) return;
        var existingStyle = asGetById('custom-background-style');
        if (existingStyle) {
            existingStyle.remove();
        }
        
        var defaultGradientStyle = asGetById('default-gradient-style');
        if (defaultGradientStyle) {
            defaultGradientStyle.remove();
        }
        
        var existingParticles = asGetById('global-particles-container');
        if (existingParticles) {
            existingParticles.remove();
        }

        var existing3DBg = asGetById('global-3d-space-bg');
        if (existing3DBg) {
            if (typeof window.destroy3DSpaceBackground === 'function') {
                window.destroy3DSpaceBackground('global-3d-space-bg');
            }
            existing3DBg.remove();
        }
        
        document.body.style.background = '';
        document.body.style.backgroundSize = '';
        document.body.style.backgroundPosition = '';
        document.body.style.backgroundRepeat = '';
        document.body.style.backgroundAttachment = '';
        document.body.style.animation = '';
    }
    
    function loadBackgroundSettings() {
        // 从当前登录用户的配置中加载背景设置
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var user = users.find(function(u) {
            return u.username === currentUser.username;
        });
        
        if (user && user.userProfile && user.userProfile.background) {
            try {
                var backgroundSettings = user.userProfile.background;
                
                // 检查是否使用IndexedDB存储
                if (backgroundSettings.useIndexedDB) {
                    var userId = user.userId || currentUser.username;
                    
                    // 从IndexedDB中读取背景图片
                    getBackgroundFromIndexedDB(userId).then(function(imageData) {
                        if (imageData) {
                            // 应用背景到当前页面
                            applyBackgroundToPage({
                                image: imageData,
                                fit: backgroundSettings.fit,
                                opacity: backgroundSettings.opacity,
                                blur: backgroundSettings.blur
                            });
                            
                            // 更新表单
                            window.tempBackground = imageData;
                            asGetById('backgroundFit').value = backgroundSettings.fit;
                            asGetById('backgroundOpacity').value = backgroundSettings.opacity;
                            asGetById('opacityValue').textContent = Math.round(backgroundSettings.opacity * 100) + '%';
                            asGetById('backgroundBlur').value = backgroundSettings.blur;
                            asGetById('blurValue').textContent = backgroundSettings.blur + 'px';
                            
                            // 更新预览
                            var preview = asGetById('backgroundPreview');
                            preview.innerHTML = '';
                            preview.style.backgroundImage = 'url(' + imageData + ')';
                            preview.style.backgroundSize = backgroundSettings.fit || 'cover';
                            preview.style.backgroundPosition = 'center';
                            
                            // 保存设置信息到localStorage供其他页面使用
                            // 不保存图片数据，其他页面会通过IndexedDB读取
                            localStorage.setItem('customBackground', JSON.stringify(backgroundSettings));
                            
                            // 显示背景详情区域
                            showBackgroundDetails();
                        } else {
                            // 如果IndexedDB中没有图片，清除背景设置
                            localStorage.removeItem('customBackground');
                            applyBackgroundToPage(null);
                        }
                    }).catch(function(error) {
                        console.error('从IndexedDB读取背景图片失败:', error);
                        // 清除背景设置
                        localStorage.removeItem('customBackground');
                        applyBackgroundToPage(null);
                    });
                } else {
                    // 传统方式，直接从localStorage读取
                    applyBackgroundToPage(backgroundSettings);
                    
                    // 更新表单
                    window.tempBackground = backgroundSettings.image;
                    asGetById('backgroundFit').value = backgroundSettings.fit;
                    asGetById('backgroundOpacity').value = backgroundSettings.opacity;
                    asGetById('opacityValue').textContent = Math.round(backgroundSettings.opacity * 100) + '%';
                    asGetById('backgroundBlur').value = backgroundSettings.blur;
                    asGetById('blurValue').textContent = backgroundSettings.blur + 'px';
                    
                    // 更新预览
                    var preview = asGetById('backgroundPreview');
                    preview.innerHTML = '';
                    preview.style.backgroundImage = 'url(' + backgroundSettings.image + ')';
                    preview.style.backgroundSize = backgroundSettings.fit || 'cover';
                    preview.style.backgroundPosition = 'center';
                    
                    // 同步到localStorage供其他页面使用
                    localStorage.setItem('customBackground', JSON.stringify(backgroundSettings));
                    
                    // 显示背景详情区域
                    showBackgroundDetails();
                }
            } catch (e) {
                console.error('加载背景设置失败:', e);
                // 清除背景设置
                localStorage.removeItem('customBackground');
                applyBackgroundToPage(null);
            }
        } else {
            // 清除背景设置
            localStorage.removeItem('customBackground');
            applyBackgroundToPage(null);
        }
    }
    
    // 系统级提示横条函数
    function showToast(options) {
        if (typeof options === 'string') {
            options = { message: options };
        }
        
        var container = asGetById('systemToastContainer');
        if (!container) {
            container = document.createElement('div');
            container.id = 'systemToastContainer';
            container.className = 'system-toast-container';
            document.body.appendChild(container);
        }
        
        var type = options.type || 'info';
        var title = options.title || '';
        var message = options.message || '';
        var duration = options.duration || 3000;
        var icon = options.icon || getToastIcon(type);
        
        var toast = document.createElement('div');
        toast.className = 'system-toast ' + type;
        
        var titleHTML = title ? '<div class="system-toast-title">' + title + '</div>' : '';
        var messageHTML = message ? '<div class="system-toast-message">' + message + '</div>' : '';
        
        toast.innerHTML = 
            '<div class="system-toast-icon"><i class="' + icon + '"></i></div>' +
            '<div class="system-toast-content">' +
                titleHTML +
                messageHTML +
            '</div>' +
            '<button class="system-toast-close" title="关闭">' +
                '<i class="fas fa-times"></i>' +
            '</button>';
        
        container.appendChild(toast);
        
        setTimeout(function() {
            toast.classList.add('show');
        }, 10);
        
        var closeBtn = toast.querySelector('.system-toast-close');
        if (closeBtn) {
            closeBtn.addEventListener('click', function() {
                hideToast(toast);
            });
        }
        
        if (duration > 0) {
            var autoHideTimer = setTimeout(function() {
                hideToast(toast);
            }, duration);
            
            toast.dataset.autoHideTimer = autoHideTimer;
        }
        
        return toast;
    }
    
    function hideToast(toast) {
        if (!toast || toast.classList.contains('hide')) {
            return;
        }
        
        toast.classList.remove('show');
        toast.classList.add('hide');
        
        if (toast.dataset.autoHideTimer) {
            clearTimeout(parseInt(toast.dataset.autoHideTimer));
        }
        
        setTimeout(function() {
            if (toast.parentNode) {
                toast.parentNode.removeChild(toast);
            }
        }, 400);
    }
    
    function getToastIcon(type) {
        switch (type) {
            case 'success': return 'fas fa-check-circle';
            case 'warning': return 'fas fa-exclamation-triangle';
            case 'error': return 'fas fa-times-circle';
            default: return 'fas fa-info-circle';
        }
    }
    
    function showToastSuccess(message, title) {
        return showToast({ type: 'success', title: title || '成功', message: message });
    }
    
    function showToastInfo(message, title) {
        return showToast({ type: 'info', title: title || '提示', message: message });
    }
    
    function showToastWarning(message, title) {
        return showToast({ type: 'warning', title: title || '警告', message: message });
    }
    
    function showToastError(message, title) {
        return showToast({ type: 'error', title: title || '错误', message: message });
    }
    
    // 智能检测提示类型
    function detectToastType(message) {
        if (!message) return 'info';
        var msg = String(message);
        
        var successKeywords = ['成功', '已保存', '已创建', '已删除', '已退出', '已标记', '已清空', '已导出', '已导入', '已复制', '已保存', '已获得', '已启用', '已关闭'];
        for (var i = 0; i < successKeywords.length; i++) {
            if (msg.indexOf(successKeywords[i]) !== -1) return 'success';
        }
        
        var errorKeywords = ['错误', '失败', '无效', '不能', '无法', '请先', '请输入', '至少', '不超过', '不一致', '未开启', '未启用', '上限', '错误', '密码错误'];
        for (var j = 0; j < errorKeywords.length; j++) {
            if (msg.indexOf(errorKeywords[j]) !== -1) return 'warning';
        }
        
        return 'info';
    }
    
    // 智能检测提示标题
    function detectToastTitle(message, type) {
        if (!message) return '';
        var msg = String(message);
        
        if (msg.indexOf('请') === 0 || msg.indexOf('无') === 0) {
            if (type === 'warning' || type === 'error') return '提示';
        }
        
        if (type === 'success') return '成功';
        if (type === 'warning') return '提示';
        return '提示';
    }

    function showAlert(message) {
        var type = detectToastType(message);
        var title = detectToastTitle(message, type);
        showToast({ type: type, title: title, message: message });
    }
    
    function hideAlert() {
        // hideAlert 函数保留用于向后兼容，toast 会自动隐藏
    }
    
    function formatDate(dateString) {
        var date = new Date(dateString);
        var year = date.getFullYear();
        var month = String(date.getMonth() + 1).padStart(2, '0');
        var day = String(date.getDate()).padStart(2, '0');
        return year + '-' + month + '-' + day;
    }
    
    function getUserGameData(gameKey, defaultValue) {
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var user = users.find(function(u) {
            return u.username === currentUser.username;
        });
        
        if (user && user.gameData && user.gameData[gameKey] !== undefined) {
            return user.gameData[gameKey];
        }
        
        return defaultValue;
    }
    
    // 深渊回响存档兜底：启动器侧 gameData 未写入时直接读取游戏自身存档
    function getAbyssAchievementsFromSave() {
        try {
            var save = JSON.parse(localStorage.getItem('echoes_of_abyss_v1') || 'null');
            if (save && save.ach) {
                return Object.keys(save.ach).filter(function(k) {
                    return save.ach[k];
                });
            }
        } catch (e) {}
        return [];
    }
    // 星灯小镇成就存档兜底读取
    function getStarlitAchievementsFromSave() {
        try {
            var raw = localStorage.getItem('starlit_town_achievements_v1');
            if (raw !== null) {
                var arr = JSON.parse(raw);
                if (Array.isArray(arr)) return arr;
            }
            var save = JSON.parse(localStorage.getItem('starlit_town_v1') || 'null');
            if (save && Array.isArray(save.achievements)) return save.achievements;
        } catch (e) {}
        return [];
    }
    var currentGame = 'all';
    // 将成就状态写回星灯小镇（存档 + 全局成就存储），实现启动器与游戏同步
    function writeStarlitAchievements(ids) {
        try {
            localStorage.setItem('starlit_town_achievements_v1', JSON.stringify(ids || []));
        } catch (e) {}
        try {
            var save = JSON.parse(localStorage.getItem('starlit_town_v1') || 'null');
            if (save) {
                save.achievements = ids || [];
                localStorage.setItem('starlit_town_v1', JSON.stringify(save));
            }
            for (var i = 0; i < 6; i++) {
                var key = 'starlit_town_slot_' + i;
                var raw = localStorage.getItem(key);
                if (!raw) continue;
                var obj = JSON.parse(raw);
                if (obj && obj.state) {
                    obj.state.achievements = ids || [];
                    localStorage.setItem(key, JSON.stringify(obj));
                }
            }
        } catch (e) {}
    }
    
    function loadGameStats() {
        var fkGamesPlayed = getUserGameData('gamesPlayed', 0);
        var fkAchievements = getUserGameData('achievements', []);
        var fkHighScore = getUserGameData('highScore', 0);
        
        var fxqGamesPlayed = getUserGameData('fxqGamesPlayed', 0);
        var fxqAchievements = getUserGameData('fxqAchievements', []);
        var fxqHighScore = getUserGameData('fxqHighScore', 0);
        
        var wzqGamesPlayed = getUserGameData('wzqGamesPlayed', 0);
        var wzqAchievements = getUserGameData('wzqAchievements', []);
        var wzqWins = getUserGameData('wzqWins', 0);
        
        var snakeGamesPlayed = getUserGameData('snakeGamesPlayed', 0);
        var snakeAchievements = getUserGameData('snakeAchievements', []);
        var snakeHighScore = getUserGameData('snakeHighScore', 0);
        var snakeTotalScore = getUserGameData('snakeTotalScore', 0);
        
        var memoryGamesPlayed = getUserGameData('memoryGamesPlayed', 0);
        var memoryAchievements = getUserGameData('memoryAchievements', []);
        var memoryHighScore = getUserGameData('memoryHighScore', 0);
        
        var colorGamesPlayed = getUserGameData('colorGamesPlayed', 0);
        var colorAchievements = getUserGameData('colorAchievements', []);
        var colorHighScore = getUserGameData('colorHighScore', 0);
        var colorTotalScore = getUserGameData('colorTotalScore', 0);
        var colorMaxCombo = getUserGameData('colorMaxCombo', 0);

        var cube3dGamesPlayed = getUserGameData('cube3dGamesPlayed', 0);
        var cube3dAchievements = getUserGameData('cube3dAchievements', []);
        var cube3dHighScore = getUserGameData('cube3dHighScore', 0);
        var cube3dMaxOrbs = getUserGameData('cube3dMaxOrbs', 0);
        var cube3dMaxTime = getUserGameData('cube3dMaxTime', 0);

        var dinoGamesPlayed = getUserGameData('dinoGamesPlayed', 0);
        var dinoAchievements = getUserGameData('dinoAchievements', []);
        var dinoHighScore = getUserGameData('dinoHighScore', 0);
        var dinoTotalScore = getUserGameData('dinoTotalScore', 0);
        var dinoTotalJumps = getUserGameData('dinoTotalJumps', 0);
        var dinoTotalDodges = getUserGameData('dinoTotalDodges', 0);

        var abyssGamesPlayed = getUserGameData('abyssGamesPlayed', 0);
        var abyssAchievements = getUserGameData('abyssAchievements', []);
        if (abyssAchievements.length === 0) abyssAchievements = getAbyssAchievementsFromSave();
        var abyssMaxDepth = getUserGameData('abyssMaxDepth', 0);

        var starlitGamesPlayed = getUserGameData('starlitGamesPlayed', 0);
        var starlitAchievements = getUserGameData('starlitAchievements', []);
        if (starlitAchievements.length === 0) starlitAchievements = getStarlitAchievementsFromSave();

        var abyssBaseAchievements = abyssAchievements.filter(function(id) { return id !== 'abyss_ruler'; });
        var starlitBaseAchievements = starlitAchievements.filter(function(id) { return id !== 'starlit_all'; });

        var totalGames = fkGamesPlayed + fxqGamesPlayed + wzqGamesPlayed + snakeGamesPlayed + memoryGamesPlayed + colorGamesPlayed + cube3dGamesPlayed + dinoGamesPlayed + starlitGamesPlayed;
        var totalScore = fkHighScore + fxqHighScore + wzqWins * 100 + snakeTotalScore + memoryHighScore + colorTotalScore + cube3dHighScore + dinoTotalScore;
        var totalWins = fkAchievements.length + fxqAchievements.length + wzqAchievements.length + snakeAchievements.length + memoryAchievements.length + colorAchievements.length + cube3dAchievements.length + dinoAchievements.length + abyssAchievements.length + starlitAchievements.length;
        var totalPlayTime = Math.floor(totalGames * 0.5);

        // 更新已存在的统计元素（部分可能已移除）
        var elTotalPlayTime = asGetById('totalPlayTime');
        if (elTotalPlayTime) elTotalPlayTime.textContent = totalPlayTime + 'h';
        var elTotalGames = asGetById('totalGames');
        if (elTotalGames) elTotalGames.textContent = totalGames;
        var elTotalWins = asGetById('totalWins');
        if (elTotalWins) elTotalWins.textContent = totalWins;
        var elTotalScore = asGetById('totalScore');
        if (elTotalScore) elTotalScore.textContent = totalScore;

        loadCheckinStats();

        var allAchievements = fkAchievements.concat(fxqAchievements, wzqAchievements, snakeAchievements, memoryAchievements, colorAchievements, cube3dAchievements, dinoAchievements, abyssBaseAchievements, starlitBaseAchievements);
        updateGameProgress(fkAchievements, 10, 'fk');
        updateGameProgress(fxqAchievements, 10, 'fxq');
        updateGameProgress(wzqAchievements, 10, 'wzq');
        updateGameProgress(snakeAchievements, 10, 'snake');
        updateGameProgress(memoryAchievements, 10, 'memory');
        updateGameProgress(colorAchievements, 10, 'color');
        updateGameProgress(cube3dAchievements, 10, 'cube3d');
        updateGameProgress(dinoAchievements, 10, 'dino');
        updateGameProgress(abyssBaseAchievements, 87, 'abyss');
        updateGameProgress(starlitBaseAchievements, 30, 'starlit');
        updateGameProgress(allAchievements, 197, 'all');

        fkAchievements.forEach(function(achievementId) {
            saveAchievementTime(achievementId);
        });
        fxqAchievements.forEach(function(achievementId) {
            saveAchievementTime(achievementId);
        });
        wzqAchievements.forEach(function(achievementId) {
            saveAchievementTime(achievementId);
        });
        snakeAchievements.forEach(function(achievementId) {
            saveAchievementTime(achievementId);
        });
        memoryAchievements.forEach(function(achievementId) {
            saveAchievementTime(achievementId);
        });
        colorAchievements.forEach(function(achievementId) {
            saveAchievementTime(achievementId);
        });
        cube3dAchievements.forEach(function(achievementId) {
            saveAchievementTime(achievementId);
        });
        dinoAchievements.forEach(function(achievementId) {
            saveAchievementTime(achievementId);
        });
        abyssAchievements.forEach(function(achievementId) {
            saveAchievementTime(achievementId);
        });
        starlitAchievements.forEach(function(achievementId) {
            saveAchievementTime(achievementId);
        });

        var specialAchievements = [];
        if (fkAchievements.length >= 10) {
            specialAchievements.push('fk_complete');
        }
        if (fxqAchievements.length >= 10) {
            specialAchievements.push('fxq_complete');
        }
        if (wzqAchievements.length >= 10) {
            specialAchievements.push('wzq_complete');
        }
        if (snakeAchievements.length >= 10) {
            specialAchievements.push('snake_complete');
        }
        if (memoryAchievements.length >= 10) {
            specialAchievements.push('memory_complete');
        }
        if (colorAchievements.length >= 9) {
            specialAchievements.push('cm_complete');
        }
        if (cube3dAchievements.length >= 10) {
            specialAchievements.push('cube3d_complete');
        }
        if (dinoAchievements.length >= 10) {
            specialAchievements.push('dino_complete');
        }
        if (abyssBaseAchievements.length >= 87 || abyssAchievements.indexOf('abyss_ruler') >= 0) {
            specialAchievements.push('abyss_ruler');
        }
        if (starlitBaseAchievements.length >= 30 || starlitAchievements.indexOf('starlit_all') >= 0) {
            specialAchievements.push('starlit_all');
        }
        updateGameProgress(specialAchievements, 10, 'special');

        updateAchievements(fkAchievements, fkGamesPlayed, fkHighScore, fxqAchievements, fxqGamesPlayed, fxqHighScore, wzqAchievements, wzqGamesPlayed, wzqWins, snakeAchievements, snakeGamesPlayed, snakeHighScore, snakeTotalScore, memoryAchievements, memoryGamesPlayed, memoryHighScore, colorAchievements, colorGamesPlayed, colorHighScore, colorTotalScore, colorMaxCombo, cube3dAchievements, cube3dGamesPlayed, cube3dHighScore, cube3dMaxOrbs, cube3dMaxTime, dinoAchievements, dinoGamesPlayed, dinoHighScore, dinoTotalScore, dinoTotalJumps, dinoTotalDodges, specialAchievements, abyssAchievements, abyssGamesPlayed, abyssMaxDepth, starlitAchievements, starlitGamesPlayed);

        setupGameSelector();
    }
    
    function updateGameProgress(unlockedAchievements, totalAchievements, gameCode) {
        var unlockedCount = unlockedAchievements.length;
        var progressPercent = Math.min((unlockedCount / totalAchievements) * 100, 100);
        
        var progressFill = asGetById(gameCode + '-progress');
        var progressText = asGetById(gameCode + '-progress-text');
        var progressPercentText = asGetById(gameCode + '-progress-percent');
        
        if (progressFill && progressText) {
            progressFill.style.width = progressPercent + '%';
            progressText.textContent = unlockedCount + '/' + totalAchievements;
        }
        
        if (progressPercentText) {
            progressPercentText.textContent = Math.round(progressPercent) + '%';
        }
    }
    
    function getGameName(gameCode) {
        var gameNames = {
            'fk': '点击方块',
            'fxq': '飞行器',
            'wzq': '五子棋',
            'snake': '贪吃蛇',
            'memory': '记忆卡牌',
            'color': '颜色匹配',
            'cube3d': '光影冲刺',
            'dino': '光影恐龙',
            'abyss': '深渊回响',
            'starlit': '星灯小镇',
            'special': '特殊成就'
        };
        return gameNames[gameCode] || gameCode;
    }
    
    function getAchievementTime(achievementId) {
        var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
        if (!currentUser.username) {
            return '';
        }
        
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var user = users.find(function(u) {
            return u.username === currentUser.username;
        });
        
        if (!user || !user.achievementTimes) {
            return '';
        }
        
        var timestamp = user.achievementTimes[achievementId];
        if (!timestamp) {
            return '';
        }
        
        var date = new Date(timestamp);
        var year = date.getFullYear();
        var month = String(date.getMonth() + 1).padStart(2, '0');
        var day = String(date.getDate()).padStart(2, '0');
        var hours = String(date.getHours()).padStart(2, '0');
        var minutes = String(date.getMinutes()).padStart(2, '0');
        
        return `${year}-${month}-${day} ${hours}:${minutes}`;
    }
    
    function saveAchievementTime(achievementId) {
        var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
        if (!currentUser.username) {
            return;
        }
        
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(u) {
            return u.username === currentUser.username;
        });
        
        if (userIndex === -1) {
            return;
        }
        
        if (!users[userIndex].achievementTimes) {
            users[userIndex].achievementTimes = {};
        }
        
        if (!users[userIndex].achievementTimes[achievementId]) {
            users[userIndex].achievementTimes[achievementId] = Date.now();
            localStorage.setItem('registeredUsers', JSON.stringify(users));
        }
    }
    
    var gameSelectorInitialized = false;
    
    function setupGameSelector() {
        if (gameSelectorInitialized) {
            return;
        }
        
        var gameSelectorBtns = asQueryAll('.game-selector-btn');
        gameSelectorBtns.forEach(function(btn) {
            btn.addEventListener('click', function() {
                gameSelectorBtns.forEach(function(b) {
                    b.classList.remove('active');
                });
                this.classList.add('active');
                currentGame = this.getAttribute('data-game');
                
                var fkGamesPlayed = getUserGameData('gamesPlayed', 0);
                var fkAchievements = getUserGameData('achievements', []);
                var fkHighScore = getUserGameData('highScore', 0);
                
                var fxqGamesPlayed = getUserGameData('fxqGamesPlayed', 0);
                var fxqAchievements = getUserGameData('fxqAchievements', []);
                var fxqHighScore = getUserGameData('fxqHighScore', 0);
                
                var wzqGamesPlayed = getUserGameData('wzqGamesPlayed', 0);
                var wzqAchievements = getUserGameData('wzqAchievements', []);
                var wzqWins = getUserGameData('wzqWins', 0);
                
                var snakeGamesPlayed = getUserGameData('snakeGamesPlayed', 0);
                var snakeAchievements = getUserGameData('snakeAchievements', []);
                var snakeHighScore = getUserGameData('snakeHighScore', 0);
                var snakeTotalScore = getUserGameData('snakeTotalScore', 0);
                
                var memoryGamesPlayed = getUserGameData('memoryGamesPlayed', 0);
                var memoryAchievements = getUserGameData('memoryAchievements', []);
                var memoryHighScore = getUserGameData('memoryHighScore', 0);
                
                var colorGamesPlayed = getUserGameData('colorGamesPlayed', 0);
                var colorAchievements = getUserGameData('colorAchievements', []);
                var colorHighScore = getUserGameData('colorHighScore', 0);
                var colorTotalScore = getUserGameData('colorTotalScore', 0);
                var colorMaxCombo = getUserGameData('colorMaxCombo', 0);

                var cube3dGamesPlayed = getUserGameData('cube3dGamesPlayed', 0);
                var cube3dAchievements = getUserGameData('cube3dAchievements', []);
                var cube3dHighScore = getUserGameData('cube3dHighScore', 0);
                var cube3dMaxOrbs = getUserGameData('cube3dMaxOrbs', 0);
                var cube3dMaxTime = getUserGameData('cube3dMaxTime', 0);

                var dinoGamesPlayed = getUserGameData('dinoGamesPlayed', 0);
                var dinoAchievements = getUserGameData('dinoAchievements', []);
                var dinoHighScore = getUserGameData('dinoHighScore', 0);
                var dinoTotalScore = getUserGameData('dinoTotalScore', 0);
                var dinoTotalJumps = getUserGameData('dinoTotalJumps', 0);
                var dinoTotalDodges = getUserGameData('dinoTotalDodges', 0);

                var abyssGamesPlayed = getUserGameData('abyssGamesPlayed', 0);
                var abyssAchievements = getUserGameData('abyssAchievements', []);
                if (abyssAchievements.length === 0) abyssAchievements = getAbyssAchievementsFromSave();
                var abyssMaxDepth = getUserGameData('abyssMaxDepth', 0);

                var starlitGamesPlayed = getUserGameData('starlitGamesPlayed', 0);
                var starlitAchievements = getUserGameData('starlitAchievements', []);
                if (starlitAchievements.length === 0) starlitAchievements = getStarlitAchievementsFromSave();
                var abyssBaseAchievements = abyssAchievements.filter(function(id) { return id !== 'abyss_ruler'; });
                var starlitBaseAchievements = starlitAchievements.filter(function(id) { return id !== 'starlit_all'; });

                var allAchievements = fkAchievements.concat(fxqAchievements, wzqAchievements, snakeAchievements, memoryAchievements, colorAchievements, cube3dAchievements, dinoAchievements, abyssBaseAchievements, starlitBaseAchievements);
                updateGameProgress(fkAchievements, 10, 'fk');
                updateGameProgress(fxqAchievements, 10, 'fxq');
                updateGameProgress(wzqAchievements, 10, 'wzq');
                updateGameProgress(snakeAchievements, 10, 'snake');
                updateGameProgress(memoryAchievements, 10, 'memory');
                updateGameProgress(colorAchievements, 10, 'color');
                updateGameProgress(cube3dAchievements, 10, 'cube3d');
                updateGameProgress(dinoAchievements, 10, 'dino');
                updateGameProgress(abyssBaseAchievements, 87, 'abyss');
                updateGameProgress(starlitBaseAchievements, 30, 'starlit');
                updateGameProgress(allAchievements, 197, 'all');

                var specialAchievements = [];
                if (fkAchievements.length >= 10) {
                    specialAchievements.push('fk_complete');
                }
                if (fxqAchievements.length >= 10) {
                    specialAchievements.push('fxq_complete');
                }
                if (wzqAchievements.length >= 10) {
                    specialAchievements.push('wzq_complete');
                }
                if (snakeAchievements.length >= 10) {
                    specialAchievements.push('snake_complete');
                }
                if (memoryAchievements.length >= 10) {
                    specialAchievements.push('memory_complete');
                }
                if (colorAchievements.length >= 9) {
                    specialAchievements.push('cm_complete');
                }
                if (cube3dAchievements.length >= 10) {
                    specialAchievements.push('cube3d_complete');
                }
                if (dinoAchievements.length >= 10) {
                    specialAchievements.push('dino_complete');
                }
                if (abyssBaseAchievements.length >= 87 || abyssAchievements.indexOf('abyss_ruler') >= 0) {
                    specialAchievements.push('abyss_ruler');
                }
                if (starlitBaseAchievements.length >= 30 || starlitAchievements.indexOf('starlit_all') >= 0) {
                    specialAchievements.push('starlit_all');
                }
                updateGameProgress(specialAchievements, 10, 'special');

                updateAchievements(fkAchievements, fkGamesPlayed, fkHighScore, fxqAchievements, fxqGamesPlayed, fxqHighScore, wzqAchievements, wzqGamesPlayed, wzqWins, snakeAchievements, snakeGamesPlayed, snakeHighScore, snakeTotalScore, memoryAchievements, memoryGamesPlayed, memoryHighScore, colorAchievements, colorGamesPlayed, colorHighScore, colorTotalScore, colorMaxCombo, cube3dAchievements, cube3dGamesPlayed, cube3dHighScore, cube3dMaxOrbs, cube3dMaxTime, dinoAchievements, dinoGamesPlayed, dinoHighScore, dinoTotalScore, dinoTotalJumps, dinoTotalDodges, specialAchievements, abyssAchievements, abyssGamesPlayed, abyssMaxDepth, starlitAchievements, starlitGamesPlayed);
            });
        });
        
        gameSelectorInitialized = true;
    }
    
    function updateAchievements(fkUnlockedAchievements, fkGamesPlayed, fkHighScore, fxqUnlockedAchievements, fxqGamesPlayed, fxqHighScore, wzqUnlockedAchievements, wzqGamesPlayed, wzqWins, snakeUnlockedAchievements, snakeGamesPlayed, snakeHighScore, snakeTotalScore, memoryUnlockedAchievements, memoryGamesPlayed, memoryHighScore, colorUnlockedAchievements, colorGamesPlayed, colorHighScore, colorTotalScore, colorMaxCombo, cube3dUnlockedAchievements, cube3dGamesPlayed, cube3dHighScore, cube3dMaxOrbs, cube3dMaxTime, dinoUnlockedAchievements, dinoGamesPlayed, dinoHighScore, dinoTotalScore, dinoTotalJumps, dinoTotalDodges, specialUnlockedAchievements, abyssUnlockedAchievements, abyssGamesPlayed, abyssMaxDepth, starlitUnlockedAchievements, starlitGamesPlayed) {
        abyssUnlockedAchievements = abyssUnlockedAchievements || [];
        abyssGamesPlayed = abyssGamesPlayed || 0;
        abyssMaxDepth = abyssMaxDepth || 0;
        starlitUnlockedAchievements = starlitUnlockedAchievements || [];
        starlitGamesPlayed = starlitGamesPlayed || 0;
        var allAchievements = [
            {
                id: 'fk_complete',
                name: '精确点击',
                desc: '解锁点击方块所有成就',
                icon: 'fa-crown',
                game: 'special',
                condition: () => fkUnlockedAchievements.length >= 10
            },
            {
                id: 'fxq_complete',
                name: '操作大师',
                desc: '解锁飞行器所有成就',
                icon: 'fa-crown',
                game: 'special',
                condition: () => fxqUnlockedAchievements.length >= 10
            },
            {
                id: 'wzq_complete',
                name: '精妙对弈',
                desc: '解锁五子棋所有成就',
                icon: 'fa-crown',
                game: 'special',
                condition: () => wzqUnlockedAchievements.length >= 10
            },
            {
                id: 'first_game',
                name: '初试锋芒',
                desc: '完成第一局游戏',
                icon: 'fa-trophy',
                game: 'fk',
                condition: () => fkGamesPlayed >= 1
            },
            {
                id: 'score_100',
                name: '百发百中',
                desc: '单局得分达到100分',
                icon: 'fa-star',
                game: 'fk',
                condition: () => fkHighScore >= 100
            },
            {
                id: 'score_200',
                name: '神射手',
                desc: '单局得分达到200分',
                icon: 'fa-bullseye',
                game: 'fk',
                condition: () => fkHighScore >= 200
            },
            {
                id: 'games_10',
                name: '游戏达人',
                desc: '累计完成10局游戏',
                icon: 'fa-gamepad',
                game: 'fk',
                condition: () => fkGamesPlayed >= 10
            },
            {
                id: 'combo_master',
                name: '连击大师',
                desc: '在一局游戏中连续点击20个方块不失误',
                icon: 'fa-fire',
                game: 'fk',
                condition: () => false
            },
            {
                id: 'speed_king',
                name: '速度之王',
                desc: '在困难难度下，10秒内获得50分',
                icon: 'fa-bolt',
                game: 'fk',
                condition: () => false
            },
            {
                id: 'perfect_start',
                name: '完美开局',
                desc: '在游戏开始前5秒内获得20分',
                icon: 'fa-rocket',
                game: 'fk',
                condition: () => false
            },
            {
                id: 'total_score_1000',
                name: '千分王者',
                desc: '累计获得1000分',
                icon: 'fa-crown',
                game: 'fk',
                condition: () => parseInt(localStorage.getItem('totalScore') || '0') >= 1000
            },
            {
                id: 'games_100',
                name: '百战百胜',
                desc: '累计完成100局游戏',
                icon: 'fa-medal',
                game: 'fk',
                condition: () => fkGamesPlayed >= 100
            },
            {
                id: 'extreme_challenge',
                name: '极限挑战',
                desc: '在困难难度下单局获得300分',
                icon: 'fa-skull',
                game: 'fk',
                condition: () => false
            },
            {
                id: 'fxq_first_game',
                name: '初次飞行',
                desc: '完成第一次飞行',
                icon: 'fa-rocket',
                game: 'fxq',
                condition: () => fxqGamesPlayed >= 1
            },
            {
                id: 'fxq_score_50',
                name: '初级飞行员',
                desc: '单局得分达到50分',
                icon: 'fa-star',
                game: 'fxq',
                condition: () => fxqHighScore >= 50
            },
            {
                id: 'fxq_score_100',
                name: '中级飞行员',
                desc: '单局得分达到100分',
                icon: 'fa-medal',
                game: 'fxq',
                condition: () => fxqHighScore >= 100
            },
            {
                id: 'fxq_score_200',
                name: '高级飞行员',
                desc: '单局得分达到200分',
                icon: 'fa-trophy',
                game: 'fxq',
                condition: () => fxqHighScore >= 200
            },
            {
                id: 'fxq_games_5',
                name: '飞行爱好者',
                desc: '累计完成5局游戏',
                icon: 'fa-plane',
                game: 'fxq',
                condition: () => fxqGamesPlayed >= 5
            },
            {
                id: 'fxq_games_10',
                name: '飞行达人',
                desc: '累计完成10局游戏',
                icon: 'fa-fighter-jet',
                game: 'fxq',
                condition: () => fxqGamesPlayed >= 10
            },
            {
                id: 'fxq_easy_master',
                name: '轻松过关',
                desc: '在简单难度下完成一局游戏',
                icon: 'fa-smile',
                game: 'fxq',
                condition: () => false
            },
            {
                id: 'fxq_hard_master',
                name: '困难征服者',
                desc: '在困难难度下完成一局游戏',
                icon: 'fa-fire',
                game: 'fxq',
                condition: () => false
            },
            {
                id: 'fxq_nightmare_survivor',
                name: '梦魇幸存者',
                desc: '在梦魇难度下完成一局游戏',
                icon: 'fa-skull',
                game: 'fxq',
                condition: () => false
            },
            {
                id: 'fxq_perfect_score',
                name: '完美飞行',
                desc: '单局得分达到300分',
                icon: 'fa-crown',
                game: 'fxq',
                condition: () => fxqHighScore >= 300
            },
            {
                id: 'wzq_first_game',
                name: '初次对弈',
                desc: '完成第一局五子棋',
                icon: 'fa-chess-board',
                game: 'wzq',
                condition: () => wzqGamesPlayed >= 1
            },
            {
                id: 'wzq_first_win',
                name: '首战告捷',
                desc: '赢得第一局五子棋',
                icon: 'fa-trophy',
                game: 'wzq',
                condition: () => wzqWins >= 1
            },
            {
                id: 'wzq_win_5',
                name: '棋艺初成',
                desc: '累计赢得5局游戏',
                icon: 'fa-medal',
                game: 'wzq',
                condition: () => wzqWins >= 5
            },
            {
                id: 'wzq_win_10',
                name: '棋坛新秀',
                desc: '累计赢得10局游戏',
                icon: 'fa-star',
                game: 'wzq',
                condition: () => wzqWins >= 10
            },
            {
                id: 'wzq_games_20',
                name: '棋迷',
                desc: '累计完成20局游戏',
                icon: 'fa-gamepad',
                game: 'wzq',
                condition: () => wzqGamesPlayed >= 20
            },
            {
                id: 'wzq_quick_win',
                name: '速战速决',
                desc: '在30步内赢得比赛',
                icon: 'fa-bolt',
                game: 'wzq',
                condition: () => false
            },
            {
                id: 'wzq_long_game',
                name: '持久战',
                desc: '完成一局超过100步的对局',
                icon: 'fa-hourglass-half',
                game: 'wzq',
                condition: () => false
            },
            {
                id: 'wzq_perfect_win',
                name: '没关就是开了？',
                desc: '在对手未落子的情况下获胜',
                icon: 'fa-crown',
                game: 'wzq',
                condition: () => false
            },
            {
                id: 'wzq_ai_master',
                name: '人机大师',
                desc: '在AI模式下赢得10局',
                icon: 'fa-robot',
                game: 'wzq',
                condition: () => false
            },
            {
                id: 'wzq_veteran',
                name: '五子棋大师',
                desc: '累计赢得50局游戏',
                icon: 'fa-chess-king',
                game: 'wzq',
                condition: () => wzqWins >= 50
            },
            {
                id: 'snake_complete',
                name: '贪吃蛇大师',
                desc: '解锁贪吃蛇所有成就',
                icon: 'fa-crown',
                game: 'special',
                condition: () => snakeUnlockedAchievements.length >= 10
            },
            {
                id: 'snake_first_game',
                name: '初次尝试',
                desc: '完成第一局贪吃蛇游戏',
                icon: 'fa-gamepad',
                game: 'snake',
                condition: () => snakeGamesPlayed >= 1
            },
            {
                id: 'snake_score_50',
                name: '初级贪吃蛇',
                desc: '单局得分达到50分',
                icon: 'fa-star',
                game: 'snake',
                condition: () => snakeHighScore >= 50
            },
            {
                id: 'snake_score_100',
                name: '中级贪吃蛇',
                desc: '单局得分达到100分',
                icon: 'fa-medal',
                game: 'snake',
                condition: () => snakeHighScore >= 100
            },
            {
                id: 'snake_score_200',
                name: '高级贪吃蛇',
                desc: '单局得分达到200分',
                icon: 'fa-trophy',
                game: 'snake',
                condition: () => snakeHighScore >= 200
            },
            {
                id: 'snake_games_5',
                name: '贪吃蛇爱好者',
                desc: '累计完成5局游戏',
                icon: 'fa-apple-alt',
                game: 'snake',
                condition: () => snakeGamesPlayed >= 5
            },
            {
                id: 'snake_games_10',
                name: '贪吃蛇达人',
                desc: '累计完成10局游戏',
                icon: 'fa-gamepad',
                game: 'snake',
                condition: () => snakeGamesPlayed >= 10
            },
            {
                id: 'snake_total_100',
                name: '累计得分王',
                desc: '累计得分达到100分',
                icon: 'fa-chart-line',
                game: 'snake',
                condition: () => snakeTotalScore >= 100
            },
            {
                id: 'snake_total_500',
                name: '贪吃蛇大师',
                desc: '累计得分达到500分',
                icon: 'fa-crown',
                game: 'snake',
                condition: () => snakeTotalScore >= 500
            },
            {
                id: 'snake_perfect_game',
                name: '完美游戏',
                desc: '在一局游戏中没有撞到任何墙壁或自己',
                icon: 'fa-check-circle',
                game: 'snake',
                condition: () => false
            },
            {
                id: 'snake_survivor',
                name: '生存大师',
                desc: '在一局游戏中存活超过2分钟',
                icon: 'fa-clock',
                game: 'snake',
                condition: () => false
            },
            {
                id: 'memory_first_game',
                name: '初次尝试',
                desc: '完成第一局记忆卡牌游戏',
                icon: 'fa-gamepad',
                game: 'memory',
                condition: () => memoryGamesPlayed >= 1
            },
            {
                id: 'memory_score_50',
                name: '初级记忆师',
                desc: '单局得分达到50分',
                icon: 'fa-star',
                game: 'memory',
                condition: () => memoryHighScore >= 50
            },
            {
                id: 'memory_score_100',
                name: '中级记忆师',
                desc: '单局得分达到100分',
                icon: 'fa-medal',
                game: 'memory',
                condition: () => memoryHighScore >= 100
            },
            {
                id: 'memory_score_200',
                name: '高级记忆师',
                desc: '单局得分达到200分',
                icon: 'fa-trophy',
                game: 'memory',
                condition: () => memoryHighScore >= 200
            },
            {
                id: 'memory_games_5',
                name: '记忆卡牌爱好者',
                desc: '累计完成5局游戏',
                icon: 'fa-memory',
                game: 'memory',
                condition: () => memoryGamesPlayed >= 5
            },
            {
                id: 'memory_games_10',
                name: '记忆卡牌达人',
                desc: '累计完成10局游戏',
                icon: 'fa-gamepad',
                game: 'memory',
                condition: () => memoryGamesPlayed >= 10
            },
            {
                id: 'memory_perfect_game',
                name: '完美记忆',
                desc: '在一局游戏中没有失误',
                icon: 'fa-check-circle',
                game: 'memory',
                condition: () => false
            },
            {
                id: 'memory_speed_master',
                name: '速度记忆',
                desc: '在困难难度下，30秒内完成游戏',
                icon: 'fa-bolt',
                game: 'memory',
                condition: () => false
            },
            {
                id: 'memory_games_20',
                name: '记忆卡牌专家',
                desc: '累计完成20局游戏',
                icon: 'fa-certificate',
                game: 'memory',
                condition: () => memoryGamesPlayed >= 20
            },
            {
                id: 'memory_score_300',
                name: '记忆大师',
                desc: '单局得分达到300分',
                icon: 'fa-crown',
                game: 'memory',
                condition: () => memoryHighScore >= 300
            },
            {
                id: 'memory_complete',
                name: '记忆王者',
                desc: '解锁记忆卡牌所有成就',
                icon: 'fa-crown',
                game: 'special',
                condition: () => memoryUnlockedAchievements.length >= 10
            },
            {
                id: 'color_first_game',
                name: '初试锋芒',
                desc: '完成第一局颜色匹配游戏',
                icon: 'fa-trophy',
                game: 'color',
                condition: () => colorGamesPlayed >= 1
            },
            {
                id: 'color_score_100',
                name: '色彩大师',
                desc: '单局得分达到100分',
                icon: 'fa-star',
                game: 'color',
                condition: () => colorHighScore >= 100
            },
            {
                id: 'color_score_200',
                name: '色彩专家',
                desc: '单局得分达到200分',
                icon: 'fa-bullseye',
                game: 'color',
                condition: () => colorHighScore >= 200
            },
            {
                id: 'color_games_10',
                name: '游戏达人',
                desc: '累计完成10局游戏',
                icon: 'fa-gamepad',
                game: 'color',
                condition: () => colorGamesPlayed >= 10
            },
            {
                id: 'color_perfect_match',
                name: '完美匹配',
                desc: '在一局游戏中连续匹配5对颜色',
                icon: 'fa-fire',
                game: 'color',
                condition: () => colorMaxCombo >= 5
            },
            {
                id: 'color_speed_master',
                name: '速度之王',
                desc: '在困难难度下，30秒内获得100分',
                icon: 'fa-bolt',
                game: 'color',
                condition: () => false
            },
            {
                id: 'color_total_score_1000',
                name: '千分王者',
                desc: '累计获得1000分',
                icon: 'fa-crown',
                game: 'color',
                condition: () => colorTotalScore >= 1000
            },
            {
                id: 'color_games_50',
                name: '色彩守护者',
                desc: '累计完成50局游戏',
                icon: 'fa-medal',
                game: 'color',
                condition: () => colorGamesPlayed >= 50
            },
            {
                id: 'color_games_100',
                name: '色彩大师',
                desc: '累计完成100局游戏',
                icon: 'fa-trophy',
                game: 'color',
                condition: () => colorGamesPlayed >= 100
            },
            {
                id: 'color_total_score_2000',
                name: '万分王者',
                desc: '累计获得2000分',
                icon: 'fa-crown',
                game: 'color',
                condition: () => colorTotalScore >= 2000
            },
            {
                id: 'cm_complete',
                name: '色彩王者',
                desc: '解锁颜色匹配所有成就',
                icon: 'fa-crown',
                game: 'special',
                condition: () => colorUnlockedAchievements.length >= 10
            },
            {
                id: 'cube3d_complete',
                name: '光影之王',
                desc: '解锁光影冲刺所有成就',
                icon: 'fa-crown',
                game: 'special',
                condition: () => cube3dUnlockedAchievements.length >= 10
            },
            {
                id: 'dino_complete',
                name: '恐龙之王',
                desc: '解锁光影恐龙所有成就',
                icon: 'fa-crown',
                game: 'special',
                condition: () => dinoUnlockedAchievements.length >= 10
            },
            {
                id: 'cube3d_first_game',
                name: '初入光廊',
                desc: '完成第一局光影冲刺',
                icon: 'fa-gamepad',
                game: 'cube3d',
                condition: () => cube3dGamesPlayed >= 1
            },
            {
                id: 'cube3d_score_100',
                name: '微光初现',
                desc: '单局得分达到100分',
                icon: 'fa-star',
                game: 'cube3d',
                condition: () => cube3dHighScore >= 100
            },
            {
                id: 'cube3d_score_300',
                name: '流光溢彩',
                desc: '单局得分达到300分',
                icon: 'fa-medal',
                game: 'cube3d',
                condition: () => cube3dHighScore >= 300
            },
            {
                id: 'cube3d_score_600',
                name: '极速辉光',
                desc: '单局得分达到600分',
                icon: 'fa-trophy',
                game: 'cube3d',
                condition: () => cube3dHighScore >= 600
            },
            {
                id: 'cube3d_games_5',
                name: '常客',
                desc: '累计完成5局游戏',
                icon: 'fa-fire',
                game: 'cube3d',
                condition: () => cube3dGamesPlayed >= 5
            },
            {
                id: 'cube3d_games_15',
                name: '光影行者',
                desc: '累计完成15局游戏',
                icon: 'fa-route',
                game: 'cube3d',
                condition: () => cube3dGamesPlayed >= 15
            },
            {
                id: 'cube3d_orbs_10',
                name: '能量收集者',
                desc: '单局收集10个能量球',
                icon: 'fa-gem',
                game: 'cube3d',
                condition: () => cube3dMaxOrbs >= 10
            },
            {
                id: 'cube3d_orbs_25',
                name: '能量狂热者',
                desc: '单局收集25个能量球',
                icon: 'fa-bolt',
                game: 'cube3d',
                condition: () => cube3dMaxOrbs >= 25
            },
            {
                id: 'cube3d_survivor_30',
                name: '坚持之心',
                desc: '单局存活30秒',
                icon: 'fa-shield-halved',
                game: 'cube3d',
                condition: () => cube3dMaxTime >= 30
            },
            {
                id: 'cube3d_survivor_60',
                name: '光之意志',
                desc: '单局存活60秒',
                icon: 'fa-crown',
                game: 'cube3d',
                condition: () => cube3dMaxTime >= 60
            },
            {
                id: 'dino_first_game',
                name: '初次尝试',
                desc: '完成第一局跳跃游戏',
                icon: 'fa-gamepad',
                game: 'dino',
                condition: () => dinoGamesPlayed >= 1
            },
            {
                id: 'dino_score_100',
                name: '初级跳跃者',
                desc: '单局得分达到100分',
                icon: 'fa-star',
                game: 'dino',
                condition: () => dinoHighScore >= 100
            },
            {
                id: 'dino_score_300',
                name: '中级跳跃者',
                desc: '单局得分达到300分',
                icon: 'fa-medal',
                game: 'dino',
                condition: () => dinoHighScore >= 300
            },
            {
                id: 'dino_score_500',
                name: '高级跳跃者',
                desc: '单局得分达到500分',
                icon: 'fa-trophy',
                game: 'dino',
                condition: () => dinoHighScore >= 500
            },
            {
                id: 'dino_games_5',
                name: '跳跃爱好者',
                desc: '累计完成5局游戏',
                icon: 'fa-apple-whole',
                game: 'dino',
                condition: () => dinoGamesPlayed >= 5
            },
            {
                id: 'dino_games_10',
                name: '跳跃达人',
                desc: '累计完成10局游戏',
                icon: 'fa-chess-knight',
                game: 'dino',
                condition: () => dinoGamesPlayed >= 10
            },
            {
                id: 'dino_jumps_100',
                name: '跳跃高手',
                desc: '单局跳跃100次',
                icon: 'fa-feather',
                game: 'dino',
                condition: () => dinoTotalJumps >= 100
            },
            {
                id: 'dino_total_1000',
                name: '累计得分王',
                desc: '累计得分达到1000分',
                icon: 'fa-chart-line',
                game: 'dino',
                condition: () => dinoTotalScore >= 1000
            },
            {
                id: 'dino_dodger',
                name: '躲避大师',
                desc: '单局躲避50个障碍',
                icon: 'fa-shield',
                game: 'dino',
                condition: () => dinoTotalDodges >= 50
            },
            {
                id: 'dino_survivor',
                name: '生存大师',
                desc: '单局存活超过60秒',
                icon: 'fa-clock',
                game: 'dino',
                condition: () => false
            },
            /* ============ 深渊回响 ============ */
            { id: 'first_run', name: '初次坠落', desc: '完成第一次冒险（无论成败）', icon: 'fa-seedling', game: 'abyss', condition: () => abyssGamesPlayed >= 1 },
            { id: 'depth5', name: '深潜者', desc: '通过第 5 层', icon: 'fa-arrow-down', game: 'abyss', condition: () => abyssMaxDepth >= 5 },
            { id: 'depth10', name: '无光之处', desc: '通过第 10 层', icon: 'fa-moon', game: 'abyss', condition: () => abyssMaxDepth >= 10 },
            { id: 'boss1', name: '地窟征服者', desc: '击败地窟领主 · 格拉姆', icon: 'fa-shield-halved', game: 'abyss', condition: () => false },
            { id: 'boss2', name: '影之猎手', desc: '击败幽影君主 · 维尔', icon: 'fa-user-secret', game: 'abyss', condition: () => false },
            { id: 'boss3', name: '熔火克星', desc: '击败熔火巨兽 · 伊格尼斯', icon: 'fa-fire', game: 'abyss', condition: () => false },
            { id: 'boss4', name: '深渊之主', desc: '击败深渊之主 · 涅赫', icon: 'fa-skull', game: 'abyss', condition: () => false },
            { id: 'win', name: '破晓者', desc: '首次完整通关深渊', icon: 'fa-sun', game: 'abyss', condition: () => false },
            { id: 'kill50', name: '击溃者', desc: '累计击杀 50 个敌人', icon: 'fa-crosshairs', game: 'abyss', condition: () => false },
            { id: 'kill200', name: '屠戮者', desc: '累计击杀 200 个敌人', icon: 'fa-biohazard', game: 'abyss', condition: () => false },
            { id: 'kill500', name: '深渊收割者', desc: '累计击杀 500 个敌人', icon: 'fa-skull-crossbones', game: 'abyss', condition: () => false },
            { id: 'rich', name: '富甲一方', desc: '单局持有 800 金币并通过游戏', icon: 'fa-coins', game: 'abyss', condition: () => false },
            { id: 'rich2000', name: '富可敌国', desc: '单局持有 2000 金币并通过游戏', icon: 'fa-building-columns', game: 'abyss', condition: () => false },
            { id: 'collector', name: '收藏家', desc: '累计购买 30 件商品', icon: 'fa-shopping-cart', game: 'abyss', condition: () => false },
            { id: 'legendary', name: '神话装备', desc: '装备一件传说品质物品', icon: 'fa-star', game: 'abyss', condition: () => false },
            { id: 'fullset', name: '全身武装', desc: '同时装备三件装备', icon: 'fa-shirt', game: 'abyss', condition: () => false },
            { id: 'crit100', name: '百步穿杨', desc: '累计暴击 100 次', icon: 'fa-bullseye', game: 'abyss', condition: () => false },
            { id: 'flawless', name: '毫发无伤', desc: '无伤击败一个精英敌人', icon: 'fa-shield', game: 'abyss', condition: () => false },
            { id: 'potions', name: '药罐子', desc: '累计使用 40 瓶药水', icon: 'fa-flask', game: 'abyss', condition: () => false },
            { id: 'skills', name: '技能大师', desc: '累计释放 150 次技能', icon: 'fa-book', game: 'abyss', condition: () => false },
            { id: 'bigHit', name: '一击必杀', desc: '单次造成 250 点伤害', icon: 'fa-bomb', game: 'abyss', condition: () => false },
            { id: 'healer', name: '生命之泉', desc: '累计治疗 1500 点生命', icon: 'fa-heart', game: 'abyss', condition: () => false },
            { id: 'explorer', name: '探索者', desc: '累计经历 20 个事件', icon: 'fa-compass', game: 'abyss', condition: () => false },
            { id: 'death10', name: '与死共舞', desc: '累计死亡 10 次', icon: 'fa-skull', game: 'abyss', condition: () => false },
            { id: 'allboss', name: '深渊终结', desc: '击败全部四位首领', icon: 'fa-crown', game: 'abyss', condition: () => false },
            { id: 'dust500', name: '灵魂富翁', desc: '累计获得 500 魂尘', icon: 'fa-gem', game: 'abyss', condition: () => false },
            { id: 'nopotion', name: '纯粹主义者', desc: '通关一局且从未使用药水', icon: 'fa-ban', game: 'abyss', condition: () => false },
            { id: 'ng1', name: '轮回者', desc: '开启轮回难度 1', icon: 'fa-rotate', game: 'abyss', condition: () => false },
            { id: 'elite20', name: '精英猎手', desc: '累计击杀 20 个精英敌人', icon: 'fa-dragon', game: 'abyss', condition: () => false },
            { id: 'scavenger30', name: '拾荒之王', desc: '累计拾取 30 件装备', icon: 'fa-gift', game: 'abyss', condition: () => false },
            { id: 'depth20', name: '极限之地', desc: '通过第 15 层', icon: 'fa-mountain', game: 'abyss', condition: () => abyssMaxDepth >= 15 },
            { id: 'xelite10', name: '叠加猎人', desc: '在深渊叠加中击杀 10 个精英敌人', icon: 'fa-dragon', game: 'abyss', condition: () => false },
            { id: 'xboss1', name: '裂痕终结', desc: '击败深渊裂痕 · 卡俄斯', icon: 'fa-hurricane', game: 'abyss', condition: () => false },
            { id: 'xboss2', name: '无光终焉', desc: '击败无光之祖 · 乌尔', icon: 'fa-circle-notch', game: 'abyss', condition: () => false },
            { id: 'xboss3', name: '极限主宰', desc: '击败极限之主 · 绝', icon: 'fa-chess-king', game: 'abyss', condition: () => false },
            { id: 'xboss4', name: '深渊主宰', desc: '击败深渊主宰 · 阒', icon: 'fa-moon', game: 'abyss', condition: () => false },
            { id: 'ng10', name: '轮回十重', desc: '通关轮回难度 10', icon: 'fa-layer-group', game: 'abyss', condition: () => false },
            { id: 'ng6', name: '轮回六重', desc: '通关轮回难度 6', icon: 'fa-list-ol', game: 'abyss', condition: () => false },
            { id: 'ng15', name: '轮回终焉', desc: '通关轮回难度 15（最高）', icon: 'fa-infinity', game: 'abyss', condition: () => false },
            { id: 'items15', name: '行囊初满', desc: '单局持有 15 件装备并通关', icon: 'fa-backpack', game: 'abyss', condition: () => false },
            { id: 'items30', name: '装备收藏家', desc: '单局持有 30 件装备并通关', icon: 'fa-box', game: 'abyss', condition: () => false },
            { id: 'items50', name: '囤积狂魔', desc: '单局持有 50 件装备并通关', icon: 'fa-warehouse', game: 'abyss', condition: () => false },
            { id: 'items100', name: '军械库', desc: '单局持有 100 件装备并通关', icon: 'fa-industry', game: 'abyss', condition: () => false },
            { id: 'items200', name: '万宝阁', desc: '单局持有 200 件装备并通关', icon: 'fa-landmark', game: 'abyss', condition: () => false },
            { id: 'atk500', name: '千钧之力', desc: '单局攻击力 ≥ 500 并通关', icon: 'fa-dumbbell', game: 'abyss', condition: () => false },
            { id: 'atk1000', name: '毁灭之力', desc: '单局攻击力 ≥ 1000 并通关', icon: 'fa-bolt', game: 'abyss', condition: () => false },
            { id: 'def200', name: '铜墙铁壁', desc: '单局防御力 ≥ 200 并通关', icon: 'fa-shield', game: 'abyss', condition: () => false },
            { id: 'def500', name: '不动如山', desc: '单局防御力 ≥ 500 并通关', icon: 'fa-chess-rook', game: 'abyss', condition: () => false },
            { id: 'critdmg200', name: '暴击精通', desc: '单局暴伤率 ≥ 200% 并通关', icon: 'fa-bullseye', game: 'abyss', condition: () => false },
            { id: 'critdmg500', name: '致命一击', desc: '单局暴伤率 ≥ 500% 并通关', icon: 'fa-bomb', game: 'abyss', condition: () => false },
            { id: 'critdmg1000', name: '湮灭暴击', desc: '单局暴伤率 ≥ 1000% 并通关', icon: 'fa-meteor', game: 'abyss', condition: () => false },
            { id: 'hp1000', name: '生命强化', desc: '单局生命值 ≥ 1000 并通关', icon: 'fa-heart', game: 'abyss', condition: () => false },
            { id: 'hp2000', name: '生命不息', desc: '单局生命值 ≥ 2000 并通关', icon: 'fa-heart-pulse', game: 'abyss', condition: () => false },
            { id: 'hp3000', name: '不朽之躯', desc: '单局生命值 ≥ 3000 并通关', icon: 'fa-heart-circle-check', game: 'abyss', condition: () => false },
            { id: 'hit500', name: '重击者', desc: '单次造成 500 点伤害', icon: 'fa-hammer', game: 'abyss', condition: () => false },
            { id: 'hit1000', name: '破军者', desc: '单次造成 1000 点伤害', icon: 'fa-bolt', game: 'abyss', condition: () => false },
            { id: 'hit5000', name: '崩山者', desc: '单次造成 5000 点伤害', icon: 'fa-mountain', game: 'abyss', condition: () => false },
            { id: 'hit10000', name: '灭城者', desc: '单次造成 10000 点伤害', icon: 'fa-meteor', game: 'abyss', condition: () => false },
            { id: 'hit20000', name: '弑神者', desc: '单次造成 20000 点伤害', icon: 'fa-galaxy', game: 'abyss', condition: () => false },
            { id: 'treaty_hp1', name: '血肉契约', desc: '签署条约「生命增幅」并通过 15 层', icon: 'fa-heart', game: 'abyss', condition: () => false },
            { id: 'treaty_atk1', name: '锋刃契约', desc: '签署条约「攻击增幅」并通过 15 层', icon: 'fa-khanda', game: 'abyss', condition: () => false },
            { id: 'treaty_def1', name: '坚壁契约', desc: '签署条约「铁壁」并通过 15 层', icon: 'fa-chess-rook', game: 'abyss', condition: () => false },
            { id: 'treaty_gold1', name: '贪欲契约', desc: '签署条约「贪婪税」并通过 15 层', icon: 'fa-sack-dollar', game: 'abyss', condition: () => false },
            { id: 'treaty_pdef1', name: '侵蚀契约', desc: '签署条约「虚弱侵蚀」并通过 15 层', icon: 'fa-band-aid', game: 'abyss', condition: () => false },
            { id: 'treaty_patk1', name: '钝锋契约', desc: '签署条约「钝刃」并通过 15 层', icon: 'fa-bolt', game: 'abyss', condition: () => false },
            { id: 'treaty_pcrt1', name: '迟滞契约', desc: '签署条约「迟缓」并通过 15 层', icon: 'fa-hourglass-half', game: 'abyss', condition: () => false },
            { id: 'treaty_shop1', name: '涨价契约', desc: '签署条约「物价微涨」并通过 15 层', icon: 'fa-tag', game: 'abyss', condition: () => false },
            { id: 'treaty_hp2', name: '血肉契约 II', desc: '签署条约「生命增幅 II」并通过 15 层', icon: 'fa-heart-pulse', game: 'abyss', condition: () => false },
            { id: 'treaty_atk2', name: '锋刃契约 II', desc: '签署条约「攻击增幅 II」并通过 15 层', icon: 'fa-swords', game: 'abyss', condition: () => false },
            { id: 'treaty_def2', name: '硬壳契约', desc: '签署条约「硬壳」并通过 15 层', icon: 'fa-shield-halved', game: 'abyss', condition: () => false },
            { id: 'treaty_pcd2', name: '心压契约', desc: '签署条约「精神压迫」并通过 15 层', icon: 'fa-brain', game: 'abyss', condition: () => false },
            { id: 'treaty_pdef2', name: '疲惫契约', desc: '签署条约「疲惫之躯」并通过 15 层', icon: 'fa-bed', game: 'abyss', condition: () => false },
            { id: 'treaty_gold2', name: '贫瘠契约', desc: '签署条约「贫瘠」并通过 15 层', icon: 'fa-coins', game: 'abyss', condition: () => false },
            { id: 'treaty_shop2', name: '通胀契约', desc: '签署条约「通货膨胀」并通过 15 层', icon: 'fa-money-bill-trend-up', game: 'abyss', condition: () => false },
            { id: 'treaty_patk3', name: '萎缩契约', desc: '签署条约「肌肉萎缩」并通过 15 层', icon: 'fa-dumbbell', game: 'abyss', condition: () => false },
            { id: 'treaty_atk3', name: '回响契约', desc: '签署条约「深渊回响」并通过 15 层', icon: 'fa-volume-high', game: 'abyss', condition: () => false },
            { id: 'treaty_php3', name: '血价契约', desc: '签署条约「血之代价」并通过 15 层', icon: 'fa-droplet', game: 'abyss', condition: () => false },
            { id: 'treaty_patk4', name: '至萎契约', desc: '签署条约「肌肉萎缩 · 极」并通过 15 层', icon: 'fa-skull', game: 'abyss', condition: () => false },
            { id: 'treaty_hp4', name: '至血契约', desc: '签署条约「生命增幅 · 极」并通过 15 层', icon: 'fa-heart', game: 'abyss', condition: () => false },
            { id: 'treaty_pcd5', name: '衰竭契约', desc: '签署条约「精神衰竭」并通过 15 层', icon: 'fa-face-tired', game: 'abyss', condition: () => false },
            { id: 'treaty_atk5', name: '凝视契约', desc: '签署条约「深渊凝视」并通过 15 层', icon: 'fa-eye', game: 'abyss', condition: () => false },
            { id: 'treaty_shop5', name: '万物通胀', desc: '签署条约「万物通胀」并通过 15 层', icon: 'fa-chart-line', game: 'abyss', condition: () => false },
            { id: 'treaty_pall5', name: '枯竭契约', desc: '签署条约「灵魂枯竭」并通过 15 层', icon: 'fa-leaf', game: 'abyss', condition: () => false },
            { id: 'treaty_score10', name: '契约学徒', desc: '单局累计签署条约达 10 分并通过 15 层', icon: 'fa-scroll', game: 'abyss', condition: () => false },
            { id: 'treaty_score30', name: '契约行者', desc: '单局累计签署条约达 30 分并通过 15 层', icon: 'fa-pen-nib', game: 'abyss', condition: () => false },
            { id: 'treaty_score45', name: '契约大师', desc: '单局累计签署条约达 45 分并通过 15 层', icon: 'fa-book', game: 'abyss', condition: () => false },
            { id: 'treaty_score60', name: '深渊同谋', desc: '单局累计签署条约达 60 分并通过 15 层', icon: 'fa-handshake', game: 'abyss', condition: () => false },
            { id: 'ch1', name: '第 1 章 · 灯熄灭的夜', desc: '完成第 1 章《灯熄灭的夜》', icon: 'fa-flag', game: 'starlit', condition: () => false },
            { id: 'ch2', name: '第 2 章 · 风车的约定', desc: '完成第 2 章《风车的约定》', icon: 'fa-flag', game: 'starlit', condition: () => false },
            { id: 'ch3', name: '第 3 章 · 甜味的风波', desc: '完成第 3 章《甜味的风波》', icon: 'fa-flag', game: 'starlit', condition: () => false },
            { id: 'ch4', name: '第 4 章 · 钟声与旧信', desc: '完成第 4 章《钟声与旧信》', icon: 'fa-flag', game: 'starlit', condition: () => false },
            { id: 'ch5', name: '第 5 章 · 末班车', desc: '完成第 5 章《末班车》', icon: 'fa-flag', game: 'starlit', condition: () => false },
            { id: 'ch6', name: '第 6 章 · 湖底的光', desc: '完成第 6 章《湖底的光》', icon: 'fa-flag', game: 'starlit', condition: () => false },
            { id: 'ch7', name: '第 7 章 · 雨夜来信', desc: '完成第 7 章《雨夜来信》', icon: 'fa-flag', game: 'starlit', condition: () => false },
            { id: 'ch8', name: '第 8 章 · 灯塔守夜人', desc: '完成第 8 章《灯塔守夜人》', icon: 'fa-flag', game: 'starlit', condition: () => false },
            { id: 'ch9', name: '第 9 章 · 星灯祭前夜', desc: '完成第 9 章《星灯祭前夜》', icon: 'fa-flag', game: 'starlit', condition: () => false },
            { id: 'ch10', name: '第 10 章 · 星灯祭', desc: '完成第 10 章《星灯祭》', icon: 'fa-flag', game: 'starlit', condition: () => false },
            { id: 'main_all', name: '故事的终点', desc: '完成全部主线章节', icon: 'fa-star', game: 'starlit', condition: () => false },
            { id: 'side_first', name: '第一份委托', desc: '完成任意一个当地委托', icon: 'fa-scroll', game: 'starlit', condition: () => false },
            { id: 'side_all', name: '走遍云海', desc: '完成所有章节的当地委托', icon: 'fa-map', game: 'starlit', condition: () => false },
            { id: 'tech_all', name: '满树灯火', desc: '点亮星灯工坊的全部科技树', icon: 'fa-lightbulb', game: 'starlit', condition: () => false },
            { id: 'level_10', name: '不再只是学徒', desc: '等级达到 Lv.10', icon: 'fa-arrow-up', game: 'starlit', condition: () => false },
            { id: 'level_20', name: '独当一面的点灯人', desc: '等级达到 Lv.20', icon: 'fa-fire', game: 'starlit', condition: () => false },
            { id: 'lights_7', name: '七灯齐明', desc: '让七盏星灯全部重新亮起', icon: 'fa-lightbulb', game: 'starlit', condition: () => false },
            { id: 'bond_first', name: '第一位挚友', desc: '让任意一位伙伴的羁绊达到 100', icon: 'fa-heart', game: 'starlit', condition: () => false },
            { id: 'bond_all', name: '谁都不许先走', desc: '所有伙伴的羁绊值全部达到 100', icon: 'fa-users', game: 'starlit', condition: () => false },
            { id: 'end_any', name: '灯火仍在', desc: '达成任意一个结局', icon: 'fa-star', game: 'starlit', condition: () => false },
            { id: 'end_five', name: '五种黎明', desc: '达成五个不同的结局', icon: 'fa-moon', game: 'starlit', condition: () => false },
            { id: 'end_all', name: '所有可能', desc: '达成全部结局', icon: 'fa-sun', game: 'starlit', condition: () => false },
            { id: 'daily_3', name: '三天的小事', desc: '累计完成 3 次每日日常', icon: 'fa-sun', game: 'starlit', condition: () => false },
            { id: 'daily_10', name: '十次日常', desc: '累计完成 10 次每日日常', icon: 'fa-hourglass-half', game: 'starlit', condition: () => false },
            { id: 'daily_all', name: '一件不落', desc: '完成全部种类的日常任务', icon: 'fa-check', game: 'starlit', condition: () => false },
            { id: 'skill_all', name: '银河在握', desc: '解锁全部星技卡牌', icon: 'fa-sparkles', game: 'starlit', condition: () => false },
            { id: 'hope_full', name: '希望满盈', desc: '让希望值达到 100', icon: 'fa-fire', game: 'starlit', condition: () => false },
            { id: 'truth_6', name: '拼图的边缘', desc: '收集 6 枚真相碎片', icon: 'fa-eye', game: 'starlit', condition: () => false },
            { id: 'battle_1', name: '首战告捷', desc: '赢得第一场战斗', icon: 'fa-khanda', game: 'starlit', condition: () => false },
            { id: 'battle_10', name: '身经百战', desc: '累计赢得 10 场战斗', icon: 'fa-shield', game: 'starlit', condition: () => false },
            { id: 'abyss_ruler', name: '深渊统治者', desc: '解锁深渊回响全部成就，加冕为深渊之主', icon: 'fa-gem', game: 'special', condition: () => abyssUnlockedAchievements.filter(id => id !== 'abyss_ruler').length >= 87 },
            { id: 'starlit_all', name: '星灯长明', desc: '解锁星灯小镇全部成就，成为云海的提灯人', icon: 'fa-star', game: 'special', condition: () => starlitUnlockedAchievements.filter(id => id !== 'starlit_all').length >= 30 }
        ];

        var allUnlocked = fkUnlockedAchievements.concat(fxqUnlockedAchievements, wzqUnlockedAchievements, snakeUnlockedAchievements, memoryUnlockedAchievements, colorUnlockedAchievements, cube3dUnlockedAchievements, dinoUnlockedAchievements, abyssUnlockedAchievements, starlitUnlockedAchievements);
        if (specialUnlockedAchievements) {
            allUnlocked = allUnlocked.concat(specialUnlockedAchievements);
        }
        
        var achievementsContainer = asGetById('achievementsList');
        achievementsContainer.innerHTML = '';
        
        var filteredAchievements = allAchievements.filter(function(achievement) {
            if (currentGame === 'all') {
                return achievement.game !== 'special';
            }
            return achievement.game === currentGame;
        });
        
        filteredAchievements.forEach(function(achievement) {
            var isUnlocked = allUnlocked.includes(achievement.id);
            var isCompleted = achievement.condition();
            
            var achievementItem = document.createElement('div');
            var className = 'achievement-item' + (isUnlocked ? ' unlocked' : ' locked');
            if (achievement.game === 'special') {
                className += ' special-achievement';
            }
            achievementItem.className = className;
            
            var progressPercent = 0;
            var progressText = '';
            
            if (isUnlocked) {
                progressPercent = 100;
                progressText = '已完成';
            } else if (achievement.id === 'first_game') {
                progressPercent = fkGamesPlayed >= 1 ? 100 : 0;
                progressText = fkGamesPlayed >= 1 ? '1/1' : '0/1';
            } else if (achievement.id === 'score_100') {
                progressPercent = Math.min((fkHighScore / 100) * 100, 100);
                progressText = fkHighScore + '/100';
            } else if (achievement.id === 'score_200') {
                progressPercent = Math.min((fkHighScore / 200) * 100, 100);
                progressText = fkHighScore + '/200';
            } else if (achievement.id === 'games_10') {
                progressPercent = Math.min((fkGamesPlayed / 10) * 100, 100);
                progressText = fkGamesPlayed + '/10';
            } else if (achievement.id === 'fxq_first_game') {
                progressPercent = fxqGamesPlayed >= 1 ? 100 : 0;
                progressText = fxqGamesPlayed >= 1 ? '1/1' : '0/1';
            } else if (achievement.id === 'fxq_score_50') {
                progressPercent = Math.min((fxqHighScore / 50) * 100, 100);
                progressText = fxqHighScore + '/50';
            } else if (achievement.id === 'fxq_score_100') {
                progressPercent = Math.min((fxqHighScore / 100) * 100, 100);
                progressText = fxqHighScore + '/100';
            } else if (achievement.id === 'fxq_score_200') {
                progressPercent = Math.min((fxqHighScore / 200) * 100, 100);
                progressText = fxqHighScore + '/200';
            } else if (achievement.id === 'fxq_score_300') {
                progressPercent = Math.min((fxqHighScore / 300) * 100, 100);
                progressText = fxqHighScore + '/300';
            } else if (achievement.id === 'fxq_games_5') {
                progressPercent = Math.min((fxqGamesPlayed / 5) * 100, 100);
                progressText = fxqGamesPlayed + '/5';
            } else if (achievement.id === 'fxq_games_10') {
                progressPercent = Math.min((fxqGamesPlayed / 10) * 100, 100);
                progressText = fxqGamesPlayed + '/10';
            } else if (achievement.id === 'wzq_first_game') {
                progressPercent = wzqGamesPlayed >= 1 ? 100 : 0;
                progressText = wzqGamesPlayed >= 1 ? '1/1' : '0/1';
            } else if (achievement.id === 'wzq_first_win') {
                progressPercent = Math.min((wzqWins / 1) * 100, 100);
                progressText = wzqWins + '/1';
            } else if (achievement.id === 'wzq_win_5') {
                progressPercent = Math.min((wzqWins / 5) * 100, 100);
                progressText = wzqWins + '/5';
            } else if (achievement.id === 'wzq_win_10') {
                progressPercent = Math.min((wzqWins / 10) * 100, 100);
                progressText = wzqWins + '/10';
            } else if (achievement.id === 'wzq_games_20') {
                progressPercent = Math.min((wzqGamesPlayed / 20) * 100, 100);
                progressText = wzqGamesPlayed + '/20';
            } else if (achievement.id === 'wzq_veteran') {
                progressPercent = Math.min((wzqWins / 50) * 100, 100);
                progressText = wzqWins + '/50';
            } else if (achievement.id === 'fk_complete') {
                progressPercent = Math.min((fkUnlockedAchievements.length / 10) * 100, 100);
                progressText = fkUnlockedAchievements.length + '/10';
            } else if (achievement.id === 'fxq_complete') {
                progressPercent = Math.min((fxqUnlockedAchievements.length / 10) * 100, 100);
                progressText = fxqUnlockedAchievements.length + '/10';
            } else if (achievement.id === 'wzq_complete') {
                progressPercent = Math.min((wzqUnlockedAchievements.length / 10) * 100, 100);
                progressText = wzqUnlockedAchievements.length + '/10';
            } else if (achievement.id === 'snake_first_game') {
                progressPercent = snakeGamesPlayed >= 1 ? 100 : 0;
                progressText = snakeGamesPlayed >= 1 ? '1/1' : '0/1';
            } else if (achievement.id === 'snake_score_50') {
                progressPercent = Math.min((snakeHighScore / 50) * 100, 100);
                progressText = snakeHighScore + '/50';
            } else if (achievement.id === 'snake_score_100') {
                progressPercent = Math.min((snakeHighScore / 100) * 100, 100);
                progressText = snakeHighScore + '/100';
            } else if (achievement.id === 'snake_score_200') {
                progressPercent = Math.min((snakeHighScore / 200) * 100, 100);
                progressText = snakeHighScore + '/200';
            } else if (achievement.id === 'snake_games_5') {
                progressPercent = Math.min((snakeGamesPlayed / 5) * 100, 100);
                progressText = snakeGamesPlayed + '/5';
            } else if (achievement.id === 'snake_games_10') {
                progressPercent = Math.min((snakeGamesPlayed / 10) * 100, 100);
                progressText = snakeGamesPlayed + '/10';
            } else if (achievement.id === 'snake_total_100') {
                progressPercent = Math.min((snakeTotalScore / 100) * 100, 100);
                progressText = snakeTotalScore + '/100';
            } else if (achievement.id === 'snake_total_500') {
                progressPercent = Math.min((snakeTotalScore / 500) * 100, 100);
                progressText = snakeTotalScore + '/500';
            } else if (achievement.id === 'snake_complete') {
                progressPercent = Math.min((snakeUnlockedAchievements.length / 10) * 100, 100);
                progressText = snakeUnlockedAchievements.length + '/10';
            } else if (achievement.id === 'cube3d_first_game') {
                progressPercent = cube3dGamesPlayed >= 1 ? 100 : 0;
                progressText = cube3dGamesPlayed >= 1 ? '1/1' : '0/1';
            } else if (achievement.id === 'cube3d_score_100') {
                progressPercent = Math.min((cube3dHighScore / 100) * 100, 100);
                progressText = cube3dHighScore + '/100';
            } else if (achievement.id === 'cube3d_score_300') {
                progressPercent = Math.min((cube3dHighScore / 300) * 100, 100);
                progressText = cube3dHighScore + '/300';
            } else if (achievement.id === 'cube3d_score_600') {
                progressPercent = Math.min((cube3dHighScore / 600) * 100, 100);
                progressText = cube3dHighScore + '/600';
            } else if (achievement.id === 'cube3d_games_5') {
                progressPercent = Math.min((cube3dGamesPlayed / 5) * 100, 100);
                progressText = cube3dGamesPlayed + '/5';
            } else if (achievement.id === 'cube3d_games_15') {
                progressPercent = Math.min((cube3dGamesPlayed / 15) * 100, 100);
                progressText = cube3dGamesPlayed + '/15';
            } else if (achievement.id === 'cube3d_orbs_10') {
                progressPercent = Math.min((cube3dMaxOrbs / 10) * 100, 100);
                progressText = cube3dMaxOrbs + '/10';
            } else if (achievement.id === 'cube3d_orbs_25') {
                progressPercent = Math.min((cube3dMaxOrbs / 25) * 100, 100);
                progressText = cube3dMaxOrbs + '/25';
            } else if (achievement.id === 'cube3d_survivor_30') {
                progressPercent = Math.min((cube3dMaxTime / 30) * 100, 100);
                progressText = cube3dMaxTime + '/30';
            } else if (achievement.id === 'cube3d_survivor_60') {
                progressPercent = Math.min((cube3dMaxTime / 60) * 100, 100);
                progressText = cube3dMaxTime + '/60';
            } else if (achievement.id === 'cube3d_complete') {
                progressPercent = Math.min((cube3dUnlockedAchievements.length / 10) * 100, 100);
                progressText = cube3dUnlockedAchievements.length + '/10';
            } else if (achievement.id === 'dino_first_game') {
                progressPercent = dinoGamesPlayed >= 1 ? 100 : 0;
                progressText = dinoGamesPlayed >= 1 ? '1/1' : '0/1';
            } else if (achievement.id === 'dino_score_100') {
                progressPercent = Math.min((dinoHighScore / 100) * 100, 100);
                progressText = dinoHighScore + '/100';
            } else if (achievement.id === 'dino_score_300') {
                progressPercent = Math.min((dinoHighScore / 300) * 100, 100);
                progressText = dinoHighScore + '/300';
            } else if (achievement.id === 'dino_score_500') {
                progressPercent = Math.min((dinoHighScore / 500) * 100, 100);
                progressText = dinoHighScore + '/500';
            } else if (achievement.id === 'dino_games_5') {
                progressPercent = Math.min((dinoGamesPlayed / 5) * 100, 100);
                progressText = dinoGamesPlayed + '/5';
            } else if (achievement.id === 'dino_games_10') {
                progressPercent = Math.min((dinoGamesPlayed / 10) * 100, 100);
                progressText = dinoGamesPlayed + '/10';
            } else if (achievement.id === 'dino_jumps_100') {
                progressPercent = Math.min((dinoTotalJumps / 100) * 100, 100);
                progressText = dinoTotalJumps + '/100';
            } else if (achievement.id === 'dino_total_1000') {
                progressPercent = Math.min((dinoTotalScore / 1000) * 100, 100);
                progressText = dinoTotalScore + '/1000';
            } else if (achievement.id === 'dino_dodger') {
                progressPercent = Math.min((dinoTotalDodges / 50) * 100, 100);
                progressText = dinoTotalDodges + '/50';
            } else if (achievement.id === 'dino_survivor') {
                progressPercent = 0;
                progressText = '0/60';
            } else if (achievement.id === 'dino_complete') {
                progressPercent = Math.min((dinoUnlockedAchievements.length / 10) * 100, 100);
                progressText = dinoUnlockedAchievements.length + '/10';
            } else if (achievement.id === 'first_run') {
                progressPercent = abyssGamesPlayed >= 1 ? 100 : 0;
                progressText = abyssGamesPlayed >= 1 ? '1/1' : '0/1';
            } else if (achievement.id === 'depth5') {
                progressPercent = Math.min((abyssMaxDepth / 5) * 100, 100);
                progressText = abyssMaxDepth + '/5';
            } else if (achievement.id === 'depth10') {
                progressPercent = Math.min((abyssMaxDepth / 10) * 100, 100);
                progressText = abyssMaxDepth + '/10';
            } else if (achievement.id === 'depth20') {
                progressPercent = Math.min((abyssMaxDepth / 15) * 100, 100);
                progressText = abyssMaxDepth + '/15';
            } else if (achievement.game === 'abyss') {
                progressPercent = isCompleted ? 100 : 0;
                progressText = isCompleted ? '已完成' : '未完成';
            } else {
                progressPercent = isCompleted ? 100 : 0;
                progressText = isCompleted ? '已完成' : '未完成';
            }
            
            achievementItem.innerHTML = `
                <div class="achievement-icon">
                    <i class="fas ${achievement.icon}"></i>
                </div>
                <div class="achievement-info">
                    <div class="achievement-name">${achievement.name}</div>
                    <div class="achievement-desc">${achievement.desc}</div>
                    ${currentGame === 'all' ? `<div class="achievement-game-tag">${getGameName(achievement.game)}</div>` : ''}
                    <div class="achievement-progress">
                        <div class="progress-bar">
                            <div class="progress-fill" style="width: ${progressPercent}%"></div>
                        </div>
                        <span class="progress-text">${progressText}</span>
                    </div>
                </div>
                ${isUnlocked ? `<div class="achievement-time">${getAchievementTime(achievement.id)}</div>` : ''}
                ${isDevModeEnabled() && achievement.game !== 'special' ? `<button class="achievement-toggle-btn" data-achievement-id="${achievement.id}" data-is-unlocked="${isUnlocked}">
                    <i class="fas ${isUnlocked ? 'fa-toggle-on' : 'fa-toggle-off'}"></i>
                </button>` : ''}
            `;
            
            achievementsContainer.appendChild(achievementItem);
            
            if (isDevModeEnabled() && achievement.game !== 'special') {
                var toggleBtn = achievementItem.querySelector('.achievement-toggle-btn');
                if (toggleBtn) {
                    toggleBtn.addEventListener('click', function(e) {
                        e.stopPropagation();
                        toggleSingleAchievement(achievement.id, achievement.game);
                    });
                }
            }
        });
    }
    
    function showDeleteAccountConfirmModal() {
        var modal = asGetById('deleteAccountConfirmModal');
        var overlay = asGetById('deleteAccountOverlay');
        modal.style.display = 'flex';
        overlay.classList.add('show');
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }
    
    function hideDeleteAccountConfirmModal() {
        var modal = asGetById('deleteAccountConfirmModal');
        var overlay = asGetById('deleteAccountOverlay');
        modal.classList.remove('show');
        overlay.classList.remove('show');
        setTimeout(function() {
            modal.style.display = 'none';
        }, 300);
    }
    
    function showLogoutConfirmModal() {
        var modal = asGetById('logoutConfirmModal') || asGetById('asLogoutConfirmModal');
        if (!modal) return;
        modal.style.display = 'flex';
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }
    
    function hideLogoutConfirmModal() {
        var modal = asGetById('logoutConfirmModal') || asGetById('asLogoutConfirmModal');
        if (!modal) return;
        modal.classList.remove('show');
        setTimeout(function() {
            modal.style.display = 'none';
        }, 300);
    }
    
    function showResetSettingsConfirmModal() {
        var modal = asGetById('resetSettingsConfirmModal');
        modal.style.display = 'flex';
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }
    
    function hideResetSettingsConfirmModal() {
        var modal = asGetById('resetSettingsConfirmModal');
        modal.classList.remove('show');
        setTimeout(function() {
            modal.style.display = 'none';
        }, 300);
    }
    
    // ==================== 开发者模式隐藏入口：连点 5 次 Logo ====================
    // 触发位置：登录页（#loginBrandIcon）、游戏中心 / 简约导航栏（.ui-min-logo）、系统设置页（.ui-min-logo）
    // 未开启开发者模式：连点 5 次弹出密码弹窗，验证通过后启用并刷新
    // 已开启开发者模式：连点 5 次弹出「是否要退出开发者模式？」确认弹窗，确认后退出
    var DEV_MODE_LOGO_CLICKS = 5;        // 需要连点的次数
    var DEV_MODE_LOGO_RESET_DELAY = 2000; // 两次点击间隔超过 2 秒则重新计数
    var devModeLogoClickCount = 0;
    var devModeLogoClickTimer = null;

    function getDevModeKey() {
        var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
        return currentUser.username || '__global__';
    }

    function initDevModeLogoTrigger() {
        var logoSelectors = ['#loginBrandIcon', '.ui-min-logo'];
        logoSelectors.forEach(function (selector) {
            var logos = asQueryAll(selector);
            for (var i = 0; i < logos.length; i++) {
                logos[i].addEventListener('click', handleDevModeLogoClick);
            }
        });
    }

    function handleDevModeLogoClick() {
        devModeLogoClickCount++;
        if (devModeLogoClickTimer) clearTimeout(devModeLogoClickTimer);
        devModeLogoClickTimer = setTimeout(function () {
            devModeLogoClickCount = 0;
        }, DEV_MODE_LOGO_RESET_DELAY);

        if (devModeLogoClickCount >= DEV_MODE_LOGO_CLICKS) {
            devModeLogoClickCount = 0;
            if (devModeLogoClickTimer) {
                clearTimeout(devModeLogoClickTimer);
                devModeLogoClickTimer = null;
            }
            fireDevModeEntry();
        }
    }

    // 触发开发者模式入口弹窗（供 Logo 连点与「关于启动器 → 内部版本号」连点复用）：
    // 已开启 → 「是否要退出开发者模式？」确认弹窗；未开启 → 开发者密码弹窗
    function fireDevModeEntry() {
        ensureDevModeTriggerModals();
        if (isDevModeEnabled()) {
            showTriggerModal('exitDevModeConfirmModal');
        } else {
            showTriggerModal('devModePasswordModal');
        }
    }

    // 动态创建触发入口所需弹窗（结构与原系统设置页开发者模式弹窗一致）
    function ensureDevModeTriggerModals() {
        if (asGetById('devModePasswordModal')) return;

        var wrap = document.createElement('div');
        wrap.innerHTML =
            '<div id="devModePasswordModal" class="custom-alert" style="display: none;">' +
                '<div class="alert-content" style="max-width: 400px;">' +
                    '<div class="alert-icon" style="color: #e74c3c;">' +
                        '<i class="fas fa-key"></i>' +
                    '</div>' +
                    '<h3>请输入开发者密码</h3>' +
                    '<div class="input-group" style="margin-bottom: 15px;">' +
                        '<i class="fas fa-lock"></i>' +
                        '<input type="password" id="devModePasswordInput" placeholder="请输入密码" style="width: 100%;">' +
                    '</div>' +
                    '<div class="modal-buttons">' +
                        '<button class="alert-confirm" id="devModePasswordCancel">取消</button>' +
                        '<button class="alert-confirm" id="devModePasswordConfirm" style="background-color: #e74c3c;">确认</button>' +
                    '</div>' +
                '</div>' +
            '</div>' +
            '<div id="devModeSuccessModal" class="custom-alert" style="display: none;">' +
                '<div class="alert-content" style="max-width: 400px;">' +
                    '<div class="alert-icon" style="color: #4CAF50;">' +
                        '<i class="fas fa-check-circle"></i>' +
                    '</div>' +
                    '<h3>验证成功</h3>' +
                    '<p style="color: #666; margin: 15px 0;">您已进入开发者模式</p>' +
                    '<div class="modal-buttons">' +
                        '<button class="alert-confirm" id="devModeSuccessOk" style="background-color: #4CAF50;">确认</button>' +
                    '</div>' +
                '</div>' +
            '</div>' +
            '<div id="exitDevModeConfirmModal" class="custom-alert" style="display: none;">' +
                '<div class="alert-content" style="max-width: 400px;">' +
                    '<div class="alert-icon" style="color: #e74c3c;">' +
                        '<i class="fas fa-power-off"></i>' +
                    '</div>' +
                    '<h3>退出开发者模式</h3>' +
                    '<p style="color: #666; margin: 15px 0;">是否要退出开发者模式？</p>' +
                    '<div class="modal-buttons">' +
                        '<button class="alert-confirm" id="exitDevModeCancel">取消</button>' +
                        '<button class="alert-confirm" id="exitDevModeConfirm" style="background-color: #e74c3c;">确认</button>' +
                    '</div>' +
                '</div>' +
            '</div>';

        while (wrap.firstChild) {
            document.body.appendChild(wrap.firstChild);
        }

        // 弹窗按钮事件（绑定一次）
        asGetById('devModePasswordCancel').addEventListener('click', function () {
            hideTriggerModal('devModePasswordModal');
        });

        asGetById('devModePasswordConfirm').addEventListener('click', function () {
            var password = asGetById('devModePasswordInput').value;
            if (password === 'admin') {
                enableDevMode();
                hideTriggerModal('devModePasswordModal');
                showTriggerModal('devModeSuccessModal');
            } else {
                showAlert('密码错误');
                asGetById('devModePasswordInput').value = '';
            }
        });

        // 支持密码输入框内按回车提交
        asGetById('devModePasswordInput').addEventListener('keyup', function (e) {
            if (e.key === 'Enter') {
                asGetById('devModePasswordConfirm').click();
            }
        });

        asGetById('devModeSuccessOk').addEventListener('click', function () {
            hideTriggerModal('devModeSuccessModal');
            location.reload();
        });

        asGetById('exitDevModeCancel').addEventListener('click', function () {
            hideTriggerModal('exitDevModeConfirmModal');
        });

        asGetById('exitDevModeConfirm').addEventListener('click', function () {
            hideTriggerModal('exitDevModeConfirmModal');
            exitDevMode();
        });
    }

    function showTriggerModal(id) {
        var modal = asGetById(id);
        if (!modal) return;
        modal.style.display = 'flex';
        setTimeout(function () {
            modal.classList.add('show');
        }, 10);
    }

    function hideTriggerModal(id) {
        var modal = asGetById(id);
        if (!modal) return;
        modal.classList.remove('show');
        setTimeout(function () {
            modal.style.display = 'none';
        }, 300);
    }

    function exitDevMode() {
        var devModeData = JSON.parse(localStorage.getItem('devModeData') || '{}');
        var key = getDevModeKey();

        if (devModeData[key]) {
            delete devModeData[key];
            localStorage.setItem('devModeData', JSON.stringify(devModeData));
        }

        showAlert('已退出开发者模式');

        setTimeout(function() {
            location.reload();
        }, 1000);
    }
    
    function showToggleAchievementsConfirmModal() {
        var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(u) {
            return u.username === currentUser.username;
        });
        
        if (userIndex === -1) return;
        
        var user = users[userIndex];
        var fkAchievements = user.gameData && user.gameData.achievements ? user.gameData.achievements : [];
        var fxqAchievements = user.gameData && user.gameData.fxqAchievements ? user.gameData.fxqAchievements : [];
        var wzqAchievements = user.gameData && user.gameData.wzqAchievements ? user.gameData.wzqAchievements : [];
        
        var snakeAchievements = user.gameData && user.gameData.snakeAchievements ? user.gameData.snakeAchievements : [];
        var memoryAchievements = user.gameData && user.gameData.memoryAchievements ? user.gameData.memoryAchievements : [];
        var colorAchievements = user.gameData && user.gameData.colorAchievements ? user.gameData.colorAchievements : [];
        var cube3dAchievements = user.gameData && user.gameData.cube3dAchievements ? user.gameData.cube3dAchievements : [];
        var dinoAchievements = user.gameData && user.gameData.dinoAchievements ? user.gameData.dinoAchievements : [];
        var abyssAchievements = user.gameData && user.gameData.abyssAchievements ? user.gameData.abyssAchievements : [];
        var starlitAchievements = user.gameData && user.gameData.starlitAchievements ? user.gameData.starlitAchievements : [];
        if (starlitAchievements.length === 0) starlitAchievements = getStarlitAchievementsFromSave();
        var allUnlocked = fkAchievements.concat(fxqAchievements, wzqAchievements, snakeAchievements, memoryAchievements, colorAchievements, cube3dAchievements, dinoAchievements, abyssAchievements, starlitAchievements);
        var totalAchievements = 199;
        
        var modal = ensureToggleAchievementsModal();
        var title = modal.querySelector('#toggleAchievementsTitle');
        var message = modal.querySelector('#toggleAchievementsMessage');

        if (allUnlocked.length >= totalAchievements) {
            title.textContent = '关闭所有成就';
            message.textContent = '此操作将关闭所有成就并清零相关游戏数据，且无法恢复。您确定要继续吗？';
        } else {
            title.textContent = '启用所有成就';
            message.textContent = '此操作将启用所有成就。您确定要继续吗？';
        }

        modal.style.display = 'flex';
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }

    // 「一键启用/关闭所有小游戏成就」确认弹窗：
    // 系统设置页使用静态 DOM；其他页面（如「关于启动器 → 开发者调试」）按相同结构/样式懒建到 body
    function ensureToggleAchievementsModal() {
        var existing = asGetById('toggleAchievementsConfirmModal');
        if (existing) return existing;

        var wrap = document.createElement('div');
        wrap.innerHTML =
            '<div id="toggleAchievementsConfirmModal" class="custom-alert">' +
                '<div class="alert-content" style="max-width: 400px;">' +
                    '<div class="alert-icon" style="color: #e74c3c;"><i class="fas fa-trophy"></i></div>' +
                    '<h3 id="toggleAchievementsTitle">确认操作</h3>' +
                    '<p id="toggleAchievementsMessage" style="color: #666; margin: 15px 0;">是否要执行此操作？</p>' +
                    '<div class="modal-buttons">' +
                        '<button class="alert-confirm" id="toggleAchievementsCancel">取消</button>' +
                        '<button class="alert-confirm" id="toggleAchievementsConfirm" style="background-color: #e74c3c;">确认</button>' +
                    '</div>' +
                '</div>' +
            '</div>';
        var modal = wrap.firstChild;
        document.body.appendChild(modal);

        modal.querySelector('#toggleAchievementsCancel').addEventListener('click', hideToggleAchievementsConfirmModal);
        modal.querySelector('#toggleAchievementsConfirm').addEventListener('click', function() {
            hideToggleAchievementsConfirmModal();
            toggleAllAchievements();
        });
        modal.addEventListener('click', function(e) {
            if (e.target === modal) hideToggleAchievementsConfirmModal();
        });
        return modal;
    }
    
    function hideToggleAchievementsConfirmModal() {
        var modal = asGetById('toggleAchievementsConfirmModal');
        modal.classList.remove('show');
        setTimeout(function() {
            modal.style.display = 'none';
        }, 300);
    }
    
    function enableDevMode() {
        var devModeData = JSON.parse(localStorage.getItem('devModeData') || '{}');

        devModeData[getDevModeKey()] = {
            enabled: true,
            enabledAt: Date.now()
        };

        localStorage.setItem('devModeData', JSON.stringify(devModeData));
    }
    
    function isDevModeEnabled() {
        var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
        var devModeData = JSON.parse(localStorage.getItem('devModeData') || '{}');
        
        if (currentUser.username && devModeData[currentUser.username] && devModeData[currentUser.username].enabled) {
            return true;
        }
        // 未登录（登录页）时启用的开发者模式存于 __global__，登录后依然生效
        if (devModeData['__global__'] && devModeData['__global__'].enabled) {
            return true;
        }
        return false;
    }
    
function bindExportImportEvents() {
    // 导出数据确认模态窗口事件监听器
    asGetById('exportDataCancel').addEventListener('click', function() {
        asGetById('exportDataConfirmModal').classList.remove('show');
        setTimeout(function() {
            asGetById('exportDataConfirmModal').style.display = 'none';
        }, 300);
    });
    
    asGetById('exportDataConfirm').addEventListener('click', function() {
        asGetById('exportDataConfirmModal').classList.remove('show');
        setTimeout(function() {
            asGetById('exportDataConfirmModal').style.display = 'none';
            exportUserData();
        }, 300);
    });
    
    // 导出数据验证模态窗口事件监听器
    asGetById('exportDataVerifyCancel').addEventListener('click', function() {
        asGetById('exportDataVerifyModal').classList.remove('show');
        setTimeout(function() {
            asGetById('exportDataVerifyModal').style.display = 'none';
        }, 300);
    });
    
    asGetById('exportDataVerifyConfirm').addEventListener('click', function() {
        var password = asGetById('verifyPassword').value;
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var user = users.find(function(u) {
            return u.username === currentUser.username;
        });
        
        if (user && user.password === password) {
            // 密码验证成功
            asGetById('exportDataVerifyModal').classList.remove('show');
            setTimeout(function() {
                asGetById('exportDataVerifyModal').style.display = 'none';
                // 执行导出操作
                exportUserData();
            }, 300);
        } else {
            // 密码验证失败
            showAlert('密码错误，请重新输入');
        }
    });
    
    // 导入数据模态窗口事件监听器
    asGetById('importDataCancel').addEventListener('click', function() {
        asGetById('importDataModal').classList.remove('show');
        setTimeout(function() {
            asGetById('importDataModal').style.display = 'none';
        }, 300);
    });
    
    asGetById('importDataConfirm').addEventListener('click', function() {
        var fileInput = asGetById('importFile');
        var file = fileInput.files[0];
        var password = asGetById('importPassword').value;
        
        if (!file) {
            showAlert('请选择一个数据文件');
            return;
        }
        
        if (!password) {
            showAlert('请输入密码');
            return;
        }
        
        // 验证密码
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var user = users.find(function(u) {
            return u.username === currentUser.username;
        });
        
        if (!user || user.password !== password) {
            showAlert('密码错误，请重新输入');
            return;
        }
        
        var reader = new FileReader();
        reader.onload = function(e) {
            try {
                var importedData = JSON.parse(e.target.result);
                
                // 验证数据是否为当前账号的数据
                if (importedData.username !== currentUser.username) {
                    showAlert('拒绝导入：数据文件不属于当前账号');
                    return;
                }
                
                // 导入数据
                importUserData(importedData);
                
                // 关闭模态窗口
                asGetById('importDataModal').classList.remove('show');
                setTimeout(function() {
                    asGetById('importDataModal').style.display = 'none';
                }, 300);
            } catch (error) {
                showAlert('导入失败：数据文件格式错误');
            }
        };
        
        reader.readAsText(file);
    });

}
    function toggleSingleAchievement(achievementId, game) {
        var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(u) {
            return u.username === currentUser.username;
        });
        
        if (userIndex === -1) return;
        
        var user = users[userIndex];
        
        if (!user.gameData) {
            user.gameData = {};
        }
        
        var achievementArrayName = '';
        if (game === 'fk') {
            achievementArrayName = 'achievements';
        } else if (game === 'fxq') {
            achievementArrayName = 'fxqAchievements';
        } else if (game === 'wzq') {
            achievementArrayName = 'wzqAchievements';
        } else if (game === 'snake') {
            achievementArrayName = 'snakeAchievements';
        } else if (game === 'memory') {
            achievementArrayName = 'memoryAchievements';
        } else if (game === 'color') {
            achievementArrayName = 'colorAchievements';
        } else if (game === 'cube3d') {
            achievementArrayName = 'cube3dAchievements';
        } else if (game === 'dino') {
            achievementArrayName = 'dinoAchievements';
        } else if (game === 'abyss') {
            achievementArrayName = 'abyssAchievements';
        } else if (game === 'starlit') {
            achievementArrayName = 'starlitAchievements';
        } else if (game === 'special') {
            achievementArrayName = 'specialAchievements';
        }
        
        if (!achievementArrayName) return;
        
        if (!user.gameData[achievementArrayName]) {
            user.gameData[achievementArrayName] = [];
        }
        
        var achievementArray = user.gameData[achievementArrayName];
        var achievementIndex = achievementArray.indexOf(achievementId);
        
        if (achievementIndex !== -1) {
            achievementArray.splice(achievementIndex, 1);
            showAlert('成就已关闭');
        } else {
            achievementArray.push(achievementId);
            saveAchievementTime(achievementId);
            showAlert('成就已启用');
        }
        
        var fkAchievements = user.gameData.achievements || [];
        var fxqAchievements = user.gameData.fxqAchievements || [];
        var wzqAchievements = user.gameData.wzqAchievements || [];
        var snakeAchievements = user.gameData.snakeAchievements || [];
        var memoryAchievements = user.gameData.memoryAchievements || [];
        var colorAchievements = user.gameData.colorAchievements || [];
        var cube3dAchievements = user.gameData.cube3dAchievements || [];
        var dinoAchievements = user.gameData.dinoAchievements || [];

        var specialAchievements = [];
        if (fkAchievements.length >= 10) {
            specialAchievements.push('fk_complete');
        }
        if (fxqAchievements.length >= 10) {
            specialAchievements.push('fxq_complete');
        }
        if (wzqAchievements.length >= 10) {
            specialAchievements.push('wzq_complete');
        }
        if (snakeAchievements.length >= 10) {
            specialAchievements.push('snake_complete');
        }
        if (memoryAchievements.length >= 10) {
            specialAchievements.push('memory_complete');
        }
        if (colorAchievements.length >= 9) {
            specialAchievements.push('cm_complete');
        }
        if (cube3dAchievements.length >= 10) {
            specialAchievements.push('cube3d_complete');
        }
        if (dinoAchievements.length >= 10) {
            specialAchievements.push('dino_complete');
        }
        
        user.gameData.specialAchievements = specialAchievements;
        
        users[userIndex] = user;
        localStorage.setItem('registeredUsers', JSON.stringify(users));

        // 同步星灯小镇：普通成就写回存档与全局存储；特殊成就同步星灯长明
        if (game === 'starlit') {
            writeStarlitAchievements(user.gameData.starlitAchievements || []);
        } else if (game === 'special' && (achievementId === 'starlit_all' || achievementId === 'abyss_ruler')) {
            var starArr = (user.gameData.starlitAchievements || []).filter(function(id) { return id !== 'starlit_all'; });
            if (achievementId === 'starlit_all' && specialAchievements.indexOf('starlit_all') >= 0) starArr.push('starlit_all');
            user.gameData.starlitAchievements = starArr;
            writeStarlitAchievements(starArr);
            localStorage.setItem('registeredUsers', JSON.stringify(users));
        }
        
        loadGameStats();
    }
    
    function toggleAllAchievements() {
        var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(u) {
            return u.username === currentUser.username;
        });
        
        if (userIndex === -1) return;
        
        var user = users[userIndex];
        
        var fkAchievements = user.gameData && user.gameData.achievements ? user.gameData.achievements : [];
        var fxqAchievements = user.gameData && user.gameData.fxqAchievements ? user.gameData.fxqAchievements : [];
        var wzqAchievements = user.gameData && user.gameData.wzqAchievements ? user.gameData.wzqAchievements : [];
        var snakeAchievements = user.gameData && user.gameData.snakeAchievements ? user.gameData.snakeAchievements : [];
        var memoryAchievements = user.gameData && user.gameData.memoryAchievements ? user.gameData.memoryAchievements : [];
        var colorAchievements = user.gameData && user.gameData.colorAchievements ? user.gameData.colorAchievements : [];
        var cube3dAchievements = user.gameData && user.gameData.cube3dAchievements ? user.gameData.cube3dAchievements : [];
        var dinoAchievements = user.gameData && user.gameData.dinoAchievements ? user.gameData.dinoAchievements : [];
        var abyssAchievements = user.gameData && user.gameData.abyssAchievements ? user.gameData.abyssAchievements : [];
        var starlitAchievements = user.gameData && user.gameData.starlitAchievements ? user.gameData.starlitAchievements : [];
        if (starlitAchievements.length === 0) starlitAchievements = getStarlitAchievementsFromSave();

        var allUnlocked = fkAchievements.concat(fxqAchievements, wzqAchievements, snakeAchievements, memoryAchievements, colorAchievements, cube3dAchievements, dinoAchievements, abyssAchievements, starlitAchievements);

        var allFkAchievements = ['first_game', 'score_100', 'score_200', 'games_10', 'combo_master', 'speed_king', 'perfect_start', 'total_score_1000', 'games_100', 'extreme_challenge'];
        var allFxqAchievements = ['fxq_first_game', 'fxq_score_50', 'fxq_score_100', 'fxq_score_200', 'fxq_games_5', 'fxq_games_10', 'fxq_easy_master', 'fxq_hard_master', 'fxq_nightmare_survivor', 'fxq_perfect_score'];
        var allWzqAchievements = ['wzq_first_game', 'wzq_first_win', 'wzq_win_5', 'wzq_win_10', 'wzq_games_20', 'wzq_quick_win', 'wzq_long_game', 'wzq_perfect_win', 'wzq_ai_master', 'wzq_veteran'];
        var allSnakeAchievements = ['snake_first_game', 'snake_score_50', 'snake_score_100', 'snake_score_200', 'snake_games_5', 'snake_games_10', 'snake_total_100', 'snake_total_500', 'snake_perfect_game', 'snake_survivor'];
        var allMemoryAchievements = ['memory_first_game', 'memory_score_50', 'memory_score_100', 'memory_score_200', 'memory_games_5', 'memory_games_10', 'memory_perfect_game', 'memory_speed_master', 'memory_games_20', 'memory_score_300'];
        var allColorAchievements = ['color_first_game', 'color_score_100', 'color_score_200', 'color_games_10', 'color_perfect_match', 'color_speed_master', 'color_total_score_1000', 'color_games_50', 'color_games_100', 'color_total_score_2000'];
        var allCube3dAchievements = ['cube3d_first_game', 'cube3d_score_100', 'cube3d_score_300', 'cube3d_score_600', 'cube3d_games_5', 'cube3d_games_15', 'cube3d_orbs_10', 'cube3d_orbs_25', 'cube3d_survivor_30', 'cube3d_survivor_60'];
        var allDinoAchievements = ['dino_first_game', 'dino_score_100', 'dino_score_300', 'dino_score_500', 'dino_games_5', 'dino_games_10', 'dino_jumps_100', 'dino_total_1000', 'dino_dodger', 'dino_survivor'];
        var allAbyssAchievements = ['first_run', 'depth5', 'depth10', 'boss1', 'boss2', 'boss3', 'boss4', 'win', 'kill50', 'kill200', 'kill500', 'rich', 'rich2000', 'collector', 'legendary', 'fullset', 'crit100', 'flawless', 'potions', 'skills', 'bigHit', 'healer', 'explorer', 'death10', 'allboss', 'dust500', 'nopotion', 'ng1', 'elite20', 'scavenger30', 'depth20', 'xelite10', 'xboss1', 'xboss2', 'xboss3', 'xboss4', 'ng10', 'ng6', 'ng15', 'items15', 'items30', 'items50', 'items100', 'items200', 'atk500', 'atk1000', 'def200', 'def500', 'critdmg200', 'critdmg500', 'critdmg1000', 'hp1000', 'hp2000', 'hp3000', 'hit500', 'hit1000', 'hit5000', 'hit10000', 'hit20000', 'treaty_hp1', 'treaty_atk1', 'treaty_def1', 'treaty_gold1', 'treaty_pdef1', 'treaty_patk1', 'treaty_pcrt1', 'treaty_shop1', 'treaty_hp2', 'treaty_atk2', 'treaty_def2', 'treaty_pcd2', 'treaty_pdef2', 'treaty_gold2', 'treaty_shop2', 'treaty_patk3', 'treaty_atk3', 'treaty_php3', 'treaty_patk4', 'treaty_hp4', 'treaty_pcd5', 'treaty_atk5', 'treaty_shop5', 'treaty_pall5', 'treaty_score10', 'treaty_score30', 'treaty_score45', 'treaty_score60', 'abyss_ruler'];
        var allStarlitAchievements = ['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6', 'ch7', 'ch8', 'ch9', 'ch10', 'main_all', 'side_first', 'side_all', 'tech_all', 'level_10', 'level_20', 'lights_7', 'bond_first', 'bond_all', 'end_any', 'end_five', 'end_all', 'daily_3', 'daily_10', 'daily_all', 'skill_all', 'hope_full', 'truth_6', 'battle_1', 'battle_10', 'starlit_all'];

        var totalAchievements = allFkAchievements.length + allFxqAchievements.length + allWzqAchievements.length + allSnakeAchievements.length + allMemoryAchievements.length + allColorAchievements.length + allCube3dAchievements.length + allDinoAchievements.length + allAbyssAchievements.length + allStarlitAchievements.length;

        if (allUnlocked.length >= totalAchievements) {
            user.gameData.achievements = [];
            user.gameData.fxqAchievements = [];
            user.gameData.wzqAchievements = [];
            user.gameData.snakeAchievements = [];
            user.gameData.memoryAchievements = [];
            user.gameData.colorAchievements = [];
            user.gameData.cube3dAchievements = [];
            user.gameData.specialAchievements = [];
            user.gameData.gamesPlayed = 0;
            user.gameData.highScore = 0;
            user.gameData.fxqGamesPlayed = 0;
            user.gameData.fxqHighScore = 0;
            user.gameData.wzqGamesPlayed = 0;
            user.gameData.wzqWins = 0;
            user.gameData.snakeGamesPlayed = 0;
            user.gameData.snakeHighScore = 0;
            user.gameData.snakeTotalScore = 0;
            user.gameData.memoryGamesPlayed = 0;
            user.gameData.memoryHighScore = 0;
            user.gameData.colorGamesPlayed = 0;
            user.gameData.colorHighScore = 0;
            user.gameData.colorTotalScore = 0;
            user.gameData.colorMaxCombo = 0;
            user.gameData.cube3dGamesPlayed = 0;
            user.gameData.cube3dHighScore = 0;
            user.gameData.cube3dTotalScore = 0;
            user.gameData.cube3dMaxOrbs = 0;
            user.gameData.cube3dMaxTime = 0;
            user.gameData.dinoAchievements = [];
            user.gameData.dinoGamesPlayed = 0;
            user.gameData.dinoHighScore = 0;
            user.gameData.dinoTotalScore = 0;
            user.gameData.dinoTotalJumps = 0;
            user.gameData.dinoTotalDodges = 0;
            user.gameData.abyssAchievements = [];
            user.gameData.abyssGamesPlayed = 0;
            user.gameData.abyssMaxDepth = 0;
            user.gameData.starlitAchievements = [];
            user.gameData.starlitGamesPlayed = 0;
            writeStarlitAchievements([]);
            showAlert('所有成就已关闭');
        } else {
            user.gameData.achievements = allFkAchievements;
            user.gameData.fxqAchievements = allFxqAchievements;
            user.gameData.wzqAchievements = allWzqAchievements;
            user.gameData.snakeAchievements = allSnakeAchievements;
            user.gameData.memoryAchievements = allMemoryAchievements;
            user.gameData.colorAchievements = allColorAchievements;
            user.gameData.cube3dAchievements = allCube3dAchievements;
            user.gameData.dinoAchievements = allDinoAchievements;
            user.gameData.abyssAchievements = allAbyssAchievements;
            user.gameData.starlitAchievements = allStarlitAchievements;
            writeStarlitAchievements(allStarlitAchievements);

            // 计算特殊成就
            var specialAchievements = [];
            if (allFkAchievements.length >= 10) {
                specialAchievements.push('fk_complete');
            }
            if (allFxqAchievements.length >= 10) {
                specialAchievements.push('fxq_complete');
            }
            if (allWzqAchievements.length >= 10) {
                specialAchievements.push('wzq_complete');
            }
            if (allSnakeAchievements.length >= 10) {
                specialAchievements.push('snake_complete');
            }
            if (allMemoryAchievements.length >= 8) {
                specialAchievements.push('memory_complete');
            }
            if (allColorAchievements.length >= 8) {
                specialAchievements.push('cm_complete');
            }
            if (allCube3dAchievements.length >= 10) {
                specialAchievements.push('cube3d_complete');
            }
            if (allDinoAchievements.length >= 10) {
                specialAchievements.push('dino_complete');
            }
            specialAchievements.push('abyss_ruler');
            specialAchievements.push('starlit_all');
            user.gameData.specialAchievements = specialAchievements;

            showAlert('所有成就已激活');
        }
        
        users[userIndex] = user;
        localStorage.setItem('registeredUsers', JSON.stringify(users));
        
        loadGameStats();
    }
    
function bindAccountActionEvents() {
    asGetById('deleteAccountCancel').addEventListener('click', function() {
        hideDeleteAccountConfirmModal();
    });
    
    asGetById('deleteAccountConfirm').addEventListener('click', function() {
        hideDeleteAccountConfirmModal();
        showDeleteAccountFinalConfirmModal();
    });
    
    asGetById('logoutCancel').addEventListener('click', function() {
        hideLogoutConfirmModal();
    });
    
    asGetById('logoutConfirm').addEventListener('click', function() {
        hideLogoutConfirmModal();
        handleLogout();
    });
    
    asGetById('resetSettingsCancel').addEventListener('click', function() {
        hideResetSettingsConfirmModal();
    });
    
    asGetById('resetSettingsConfirm').addEventListener('click', function() {
        hideResetSettingsConfirmModal();
        resetAllSettings();
    });
    
}
    // 获取注销账号验证码
    function fetchDeleteAccountCaptcha(event) {
        if (event) {
            event.stopPropagation();
            event.preventDefault();
        }
        
        const captchaEl = asGetById('deleteAccountCaptchaImage');
        
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        let code = '';
        for (let i = 0; i < 4; i++) {
            code += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        
        const timestamp = Date.now();
        const colors = ['#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4', '#ffeaa7', '#dfe6e9', '#fd79a8', '#a29bfe'];
        const randomColor = colors[Math.floor(Math.random() * colors.length)];
        const imageUrl = `https://dummyimage.com/100x40/${randomColor.substring(1)}/ffffff&text=${code}&t=${timestamp}`;
        
        captchaEl.innerHTML = `<img src="${imageUrl}" alt="验证码" style="width: 100%; height: 100%; object-fit: contain; pointer-events: none;">`;
        
        // 重新绑定点击事件
        captchaEl.addEventListener('click', function(e) {
            fetchDeleteAccountCaptcha(e);
        });
        
        window.currentDeleteAccountCaptchaCode = code;
    }

    function showDeleteAccountFinalConfirmModal() {
        var modal = asGetById('deleteAccountFinalConfirmModal');
        var input = asGetById('deleteAccountConfirmInput');
        var checkbox = asGetById('deleteAccountAgreeCheckbox');
        var captchaInput = asGetById('deleteAccountCaptchaInput');
        input.value = '';
        captchaInput.value = '';
        checkbox.checked = false;
        
        // 初始化验证码
        fetchDeleteAccountCaptcha();
        
        modal.style.display = 'flex';
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }
    
    function hideDeleteAccountFinalConfirmModal() {
        var modal = asGetById('deleteAccountFinalConfirmModal');
        var overlay = asGetById('deleteAccountOverlay');
        modal.classList.remove('show');
        overlay.classList.remove('show');
        setTimeout(function() {
            modal.style.display = 'none';
        }, 300);
    }
    
    function handleTermsAction() {
        var checkbox = asGetById('termsAgreementCheckbox');
        if (checkbox.checked) {
            showTermsAgreementModal();
        } else {
            showAlert('请先勾选"我已阅读并同意用户条款"');
        }
    }
    
    function handlePrivacyAction() {
        var checkbox = asGetById('privacyAgreementCheckbox');
        if (checkbox.checked) {
            showTermsAgreementModal();
        } else {
            showAlert('请先勾选"我已阅读并同意用户条款"');
        }
    }
    
    function showTermsAgreementModal() {
        var modal = asGetById('termsAgreementModal');
        modal.style.display = 'flex';
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }
    
    function hideTermsAgreementModal() {
        var modal = asGetById('termsAgreementModal');
        modal.classList.remove('show');
        setTimeout(function() {
            modal.style.display = 'none';
        }, 300);
    }
    
    function showRejectTermsConfirmModal() {
        hideTermsAgreementModal();
        var modal = asGetById('rejectTermsConfirmModal');
        modal.style.display = 'flex';
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }
    
    function hideRejectTermsConfirmModal() {
        var modal = asGetById('rejectTermsConfirmModal');
        modal.classList.remove('show');
        setTimeout(function() {
            modal.style.display = 'none';
        }, 300);
    }
    
    function confirmRejectTerms() {
        hideRejectTermsConfirmModal();
        
        var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
        var username = currentUser.username;
        
        if (username) {
            var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
            var user = users.find(function(u) {
                return u.username === username;
            });
            
            if (user && user.loginHistory && user.loginHistory.length > 0) {
                user.loginHistory[0].status = '已退出';
                
                var userIndex = users.findIndex(function(u) {
                    return u.username === username;
                });
                if (userIndex !== -1) {
                    users[userIndex] = user;
                    localStorage.setItem('registeredUsers', JSON.stringify(users));
                }
            }
        }
        
        localStorage.removeItem('currentUser');
        localStorage.removeItem('isLoggedIn');
        localStorage.removeItem('rememberMe');
        localStorage.removeItem('savedUsername');
        localStorage.removeItem('savedPassword');
        localStorage.removeItem('autoLogin');
        localStorage.removeItem('currentUserAvatar');
        localStorage.removeItem('customBackground');
        localStorage.removeItem('skipSecurityVerify');
        localStorage.removeItem('skipSecurityVerifyExpire');
        
        document.body.classList.add('page-transition-out');
        setTimeout(function() {
            window.location.href = asIndexHref();
        }, 500);
    }
    
function bindDeleteAccountFinalEvents() {
    asGetById('deleteAccountFinalCancel').addEventListener('click', function() {
        hideDeleteAccountFinalConfirmModal();
    });
    
    asGetById('deleteAccountFinalConfirm').addEventListener('click', function() {
        var input = asGetById('deleteAccountConfirmInput');
        var checkbox = asGetById('deleteAccountAgreeCheckbox');
        var captchaInput = asGetById('deleteAccountCaptchaInput');
        var confirmText = input.value.trim();
        var isAgreed = checkbox.checked;
        var captchaValue = captchaInput.value.trim().toUpperCase();
        var expectedCaptcha = window.currentDeleteAccountCaptchaCode;
        
        if (!isAgreed) {
            showAlert('请先勾选"我已阅读并确认用户协议及其条款"');
        } else if (confirmText !== '确认注销') {
            showAlert('请输入"确认注销"以继续操作');
        } else if (!captchaValue) {
            showAlert('请输入验证码');
        } else if (captchaValue !== expectedCaptcha) {
            showAlert('验证码错误，请重新输入');
            fetchDeleteAccountCaptcha();
        } else {
            hideDeleteAccountFinalConfirmModal();
            deleteAccount();
        }
    });
    
}
    function loadCheckinStats() {
        var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
        if (!currentUser.username) {
            var elTotalCheckinDays = asGetById('totalCheckinDays');
            if (elTotalCheckinDays) elTotalCheckinDays.textContent = '0';
            var elCheckinPoints = asGetById('checkinPoints');
            if (elCheckinPoints) elCheckinPoints.textContent = '0';
            var elConsecutiveDays = asGetById('consecutiveDays');
            if (elConsecutiveDays) elConsecutiveDays.textContent = '0';
            var elMonthCheckinDays = asGetById('monthCheckinDays');
            if (elMonthCheckinDays) elMonthCheckinDays.textContent = '0';
            return;
        }
        
        var today = new Date();
        var currentYear = today.getFullYear();
        var currentMonth = today.getMonth() + 1;
        var currentDay = today.getDate();
        
        var totalCheckinDays = 0;
        var totalPoints = 0;
        var consecutiveDays = 0;
        var monthCheckinDays = 0;
        
        var checkinKey = 'checkin_' + currentUser.username + '_' + currentYear + '_' + currentMonth;
        var checkinData = JSON.parse(localStorage.getItem(checkinKey) || '{}');
        
        var pointsKey = 'points_' + currentUser.username;
        totalPoints = parseInt(localStorage.getItem(pointsKey) || '0');
        
        var allCheckinData = {};
        for (var year = 2020; year <= currentYear; year++) {
            for (var month = 1; month <= 12; month++) {
                if (year === currentYear && month > currentMonth) {
                    continue;
                }
                var key = 'checkin_' + currentUser.username + '_' + year + '_' + month;
                var data = JSON.parse(localStorage.getItem(key) || '{}');
                for (var day in data) {
                    totalCheckinDays++;
                    allCheckinData[year + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0')] = data[day];
                }
            }
        }
        
        var tempConsecutive = 0;
        var maxConsecutive = 0;
        var sortedDates = Object.keys(allCheckinData).sort();
        
        if (sortedDates.length > 0) {
            var lastDate = new Date(sortedDates[sortedDates.length - 1]);
            var currentDate = new Date(lastDate);
            
            tempConsecutive = 1;
            maxConsecutive = 1;
            
            for (var i = sortedDates.length - 2; i >= 0; i--) {
                var prevDate = new Date(sortedDates[i]);
                var diffTime = currentDate.getTime() - prevDate.getTime();
                var diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                
                if (diffDays === 1) {
                    tempConsecutive++;
                    maxConsecutive = Math.max(maxConsecutive, tempConsecutive);
                } else {
                    tempConsecutive = 1;
                }
                
                currentDate = prevDate;
            }
        }
        
        var todayStr = currentYear + '-' + String(currentMonth).padStart(2, '0') + '-' + String(currentDay).padStart(2, '0');
        if (allCheckinData[todayStr]) {
            consecutiveDays = maxConsecutive;
        } else {
            var yesterday = new Date(today);
            yesterday.setDate(yesterday.getDate() - 1);
            var yesterdayStr = yesterday.getFullYear() + '-' + String(yesterday.getMonth() + 1).padStart(2, '0') + '-' + String(yesterday.getDate()).padStart(2, '0');
            
            if (allCheckinData[yesterdayStr]) {
                consecutiveDays = maxConsecutive;
            } else {
                consecutiveDays = 0;
            }
        }
        
        monthCheckinDays = Object.keys(checkinData).length;
        
        var elTotalCheckinDays = asGetById('totalCheckinDays');
        if (elTotalCheckinDays) elTotalCheckinDays.textContent = totalCheckinDays;
        var elCheckinPoints = asGetById('checkinPoints');
        if (elCheckinPoints) elCheckinPoints.textContent = totalPoints;
        var elConsecutiveDays = asGetById('consecutiveDays');
        if (elConsecutiveDays) elConsecutiveDays.textContent = consecutiveDays;
        var elMonthCheckinDays = asGetById('monthCheckinDays');
        if (elMonthCheckinDays) elMonthCheckinDays.textContent = monthCheckinDays;
    }
    
    function initializeTermsNavigation() {
        var navItems = asQueryAll('.terms-nav-item');
        
        navItems.forEach(function(item) {
            item.addEventListener('click', function() {
                var targetId = this.getAttribute('data-target');
                
                var termsLayout = this.closest('.terms-layout');
                
                var navItemsInLayout = termsLayout.querySelectorAll('.terms-nav-item');
                navItemsInLayout.forEach(function(navItem) {
                    navItem.classList.remove('active');
                });
                this.classList.add('active');
                
                var sectionsInLayout = termsLayout.querySelectorAll('.terms-section');
                sectionsInLayout.forEach(function(section) {
                    section.style.display = 'none';
                });
                
                var targetSection = termsLayout.querySelector('#' + targetId);
                if (targetSection) {
                    targetSection.style.display = 'block';
                    targetSection.style.animation = 'none';
                    setTimeout(function() {
                        targetSection.style.animation = 'fadeIn 0.3s ease';
                    }, 10);
                }
            });
        });
    }

function bindAgreementLinkEvents() {
    // 处理用户协议链接
    asQueryAll('.agreement-link').forEach(function(link) {
        link.addEventListener('click', function(e) {
            e.preventDefault();
            var type = this.getAttribute('data-type');
            if (type === 'terms') {
                showTermsModal();
            } else if (type === 'privacy') {
                showPrivacyModal();
            }
        });
    });

}
    // 显示用户协议模态框
    function showTermsModal() {
        var termsModal = asGetById('termsModal');
        if (termsModal) {
            termsModal.style.display = 'flex';
            setTimeout(function() {
                termsModal.classList.add('show');
            }, 10);
        }
    }

    // 显示隐私政策模态框
    function showPrivacyModal() {
        var privacyModal = asGetById('privacyModal');
        if (privacyModal) {
            privacyModal.style.display = 'flex';
            setTimeout(function() {
                privacyModal.classList.add('show');
            }, 10);
        }
    }
    
    // 联网预设背景图片数据
    var onlinePresetBackgrounds = [
        {
            id: 1,
            name: '星空之夜',
            url: 'https://images.unsplash.com/photo-1462331940025-496dfbfc7564?w=800&h=600&fit=crop'
        },
        {
            id: 2,
            name: '山脉日出',
            url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=800&h=600&fit=crop'
        },
        {
            id: 3,
            name: '静水流深',
            url: 'https://images.unsplash.com/photo-1518837695005-2083093ee35b?w=800&h=600&fit=crop'
        },
        {
            id: 4,
            name: '城市夜景',
            url: 'https://images.unsplash.com/photo-1519501025264-65ba15a82390?w=800&h=600&fit=crop'
        },
        {
            id: 5,
            name: '森林小径',
            url: 'https://images.unsplash.com/photo-1448375240586-882707db888b?w=800&h=600&fit=crop'
        },
        {
            id: 6,
            name: '海边日落',
            url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=800&h=600&fit=crop'
        },
        {
            id: 7,
            name: '雪景森林',
            url: 'https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?w=800&h=600&fit=crop'
        },
        {
            id: 8,
            name: '沙漠孤烟',
            url: 'https://images.unsplash.com/photo-1509316975850-ff9c5deb0cd9?w=800&h=600&fit=crop'
        },
        {
            id: 9,
            name: '极光奇观',
            url: 'https://images.unsplash.com/photo-1483347756197-71ef80e95f73?w=800&h=600&fit=crop'
        }
    ];
    
    // 本地预设背景图片数据
    var localPresetBackgrounds = [
        {
            id: 1,
            name: '玄砂波纹',
            url: '../bgimg/bg1.jpg'
        },
        {
            id: 2,
            name: '峻钢方隅',
            url: '../bgimg/bg2.jpg'
        },
        {
            id: 3,
            name: '橙紫弧光',
            url: '../bgimg/bg3.jpg'
        },
        {
            id: 4,
            name: '素灰柔峦',
            url: '../bgimg/bg4.jpg'
        },
        {
            id: 5,
            name: '玄锋曜珠',
            url: '../bgimg/bg5.jpg'
        },
        {
            id: 6,
            name: '晶叠幻彩',
            url: '../bgimg/bg6.jpg'
        },
        {
            id: 7,
            name: '幽紫凝澜',
            url: '../bgimg/bg7.jpg'
        },
        {
            id: 8,
            name: '靛蓝流韵',
            url: '../bgimg/bg8.jpg'
        },
        {
            id: 9,
            name: '玫紫迤光',
            url: '../bgimg/bg9.jpg'
        }
    ];
    
    // 当前使用的预设背景数据
    var presetBackgrounds = onlinePresetBackgrounds;
    
    // 当前选中的预设背景
    var selectedPresetBackground = null;
    
    // 打开预设背景选择窗口
    function openPresetBackgroundModal() {
        var modal = asGetById('presetBackgroundModal');
        if (modal) {
            modal.classList.add('show');
            selectedPresetBackground = null;
            renderPresetBackgrounds();
            updateConfirmButtonState();
        }
    }
    
    // 切换预设背景数据源
    function switchPresetSource(isOnline) {
        presetBackgrounds = isOnline ? onlinePresetBackgrounds : localPresetBackgrounds;
        selectedPresetBackground = null;
        renderPresetBackgrounds();
        updateConfirmButtonState();
    }
    
    // 关闭预设背景选择窗口
    function closePresetBackgroundModal() {
        var modal = asGetById('presetBackgroundModal');
        if (modal) {
            modal.classList.remove('show');
            selectedPresetBackground = null;
        }
    }
    
    // 移动端触摸滑动支持
    function initPresetBackgroundTouchSupport() {
        var modal = asGetById('presetBackgroundModal');
        var container = asQuery('.preset-background-container');
        if (!modal || !container) return;
        
        var startY = 0;
        var currentY = 0;
        var deltaY = 0;
        var isDragging = false;
        var startTop = 0;
        
        container.addEventListener('touchstart', function(e) {
            if (e.touches.length === 1) {
                startY = e.touches[0].clientY;
                isDragging = true;
                startTop = parseInt(window.getComputedStyle(container).transform.split(',')[5] || '0');
            }
        }, { passive: true });
        
        container.addEventListener('touchmove', function(e) {
            if (!isDragging) return;
            
            currentY = e.touches[0].clientY;
            deltaY = currentY - startY;
            
            if (deltaY > 0) {
                var translateY = Math.min(deltaY * 0.5, window.innerHeight * 0.5);
                container.style.transform = 'translateY(' + translateY + 'px)';
            }
        }, { passive: true });
        
        container.addEventListener('touchend', function() {
            if (!isDragging) return;
            isDragging = false;
            
            var threshold = window.innerHeight * 0.2;
            
            if (deltaY > threshold) {
                closePresetBackgroundModal();
            } else {
                container.style.transform = '';
            }
            
            deltaY = 0;
        });
        
        modal.addEventListener('click', function(e) {
            if (e.target === modal) {
                closePresetBackgroundModal();
            }
        });
    }
    
    // 渲染预设背景图片
    function renderPresetBackgrounds() {
        var grid = asGetById('presetBackgroundGrid');
        if (!grid) return;
        
        grid.innerHTML = '';
        
        presetBackgrounds.forEach(function(background) {
            var item = document.createElement('div');
            item.className = 'preset-background-item' + (selectedPresetBackground && selectedPresetBackground.id === background.id ? ' selected' : '');
            var presetAssetUrl = asAssetUrl(background.url);
            item.setAttribute('data-url', presetAssetUrl);
            item.setAttribute('data-name', background.name);
            item.setAttribute('data-id', background.id);
            
            item.innerHTML = `
                <img src="${presetAssetUrl}" alt="${background.name}" loading="lazy">
                <div class="preset-background-name">${background.name}</div>
                ${selectedPresetBackground && selectedPresetBackground.id === background.id ? '<div class="preset-background-check"><i class="fas fa-check"></i></div>' : ''}
            `;
            
            item.addEventListener('click', function() {
                togglePresetBackgroundSelection(background);
            });
            
            grid.appendChild(item);
        });
    }
    
    // 切换预设背景选中状态
    function togglePresetBackgroundSelection(background) {
        // 清除之前的选中状态
        var previousSelected = asQuery('.preset-background-item.selected');
        if (previousSelected) {
            previousSelected.classList.remove('selected');
            var checkIcon = previousSelected.querySelector('.preset-background-check');
            if (checkIcon) {
                checkIcon.remove();
            }
        }
        
        // 设置新的选中状态
        if (selectedPresetBackground && selectedPresetBackground.id === background.id) {
            selectedPresetBackground = null;
        } else {
            selectedPresetBackground = background;
            var currentItem = asQuery('.preset-background-item[data-id="' + background.id + '"]');
            if (currentItem) {
                currentItem.classList.add('selected');
                var checkDiv = document.createElement('div');
                checkDiv.className = 'preset-background-check';
                checkDiv.innerHTML = '<i class="fas fa-check"></i>';
                currentItem.appendChild(checkDiv);
            }
        }
        
        updateConfirmButtonState();
    }
    
    // 更新确认按钮状态
    function updateConfirmButtonState() {
        var confirmBtn = asGetById('confirmPresetBtn');
        if (confirmBtn) {
            confirmBtn.disabled = !selectedPresetBackground;
        }
    }
    
    // 确认应用选中的预设背景
    function confirmPresetBackground() {
        if (!selectedPresetBackground) return;
        
        var url = asAssetUrl(selectedPresetBackground.url);
        var name = selectedPresetBackground.name;
        
        // 更新预览
        var preview = asGetById('backgroundPreview');
        if (preview) {
            // 清空innerHTML，移除之前上传的img标签等内容
            preview.innerHTML = '';
            // 设置背景图片样式
            preview.style.backgroundImage = 'url(' + url + ')';
            preview.style.backgroundSize = 'cover';
            preview.style.backgroundPosition = 'center';
            preview.style.backgroundRepeat = 'no-repeat';
        }
        
        // 显示背景详情区域
        showBackgroundDetails();
        
        // 保存背景设置
        var fit = asGetById('backgroundFit').value;
        var opacity = parseFloat(asGetById('backgroundOpacity').value);
        var blur = parseInt(asGetById('backgroundBlur').value);
        
        // 将本地相对路径转换为相对于根目录的路径
        var savedUrl = url;
        if (url.startsWith('../bgimg/')) {
            savedUrl = url.substring(3);
        }
        
        var backgroundSettings = {
            image: savedUrl,
            fit: fit,
            opacity: opacity,
            blur: blur,
            useIndexedDB: false
        };
        
        // 保存到用户配置
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });
        
        if (userIndex !== -1) {
            if (!users[userIndex].userProfile) {
                users[userIndex].userProfile = {};
            }
            users[userIndex].userProfile.background = backgroundSettings;
            localStorage.setItem('registeredUsers', JSON.stringify(users));
        }
        
        localStorage.setItem('customBackground', JSON.stringify(backgroundSettings));
        
        // 应用到当前页面
        applyBackgroundToPage(backgroundSettings);
        
        // 关闭窗口
        closePresetBackgroundModal();
        
        showAlert('背景图片已更新为 "' + name + '"');
    }
    
    // 取消选择
    function cancelPresetBackground() {
        closePresetBackgroundModal();
    }
    
    var defaultBackgrounds = [
        {
            id: 'default-bg-1',
            name: '梦幻粉紫',
            gradient: 'radial-gradient(ellipse at 20% 20%, rgba(212, 93, 121, 0.15) 0%, transparent 50%), radial-gradient(ellipse at 80% 80%, rgba(102, 126, 234, 0.12) 0%, transparent 50%), radial-gradient(ellipse at 50% 50%, rgba(230, 126, 138, 0.08) 0%, transparent 60%), linear-gradient(135deg, #fdf2f8 0%, #fae8ff 25%, #f5f3ff 50%, #eff6ff 75%, #f0fdfa 100%)',
            category: 'system'
        },
        {
            id: 'default-bg-2',
            name: '深海幽蓝',
            gradient: 'radial-gradient(ellipse at 30% 20%, rgba(30, 58, 138, 0.15) 0%, transparent 50%), radial-gradient(ellipse at 70% 80%, rgba(139, 92, 246, 0.12) 0%, transparent 50%), radial-gradient(ellipse at 50% 50%, rgba(14, 165, 233, 0.1) 0%, transparent 60%), linear-gradient(135deg, #e0f2fe 0%, #e0e7ff 33%, #f3e8ff 66%, #ecfeff 100%)',
            category: 'system'
        },
        {
            id: 'default-bg-3',
            name: '晨曦暖阳',
            gradient: 'radial-gradient(ellipse at 20% 80%, rgba(251, 146, 60, 0.18) 0%, transparent 50%), radial-gradient(ellipse at 80% 20%, rgba(253, 224, 71, 0.15) 0%, transparent 50%), radial-gradient(ellipse at 50% 50%, rgba(251, 191, 36, 0.1) 0%, transparent 60%), linear-gradient(135deg, #fffbeb 0%, #fef3c7 25%, #fde68a 50%, #fcd34d 75%, #fbbf24 100%)',
            category: 'system'
        },
        {
            id: 'default-bg-4',
            name: '森林绿意',
            gradient: 'radial-gradient(ellipse at 30% 30%, rgba(21, 128, 61, 0.15) 0%, transparent 50%), radial-gradient(ellipse at 70% 70%, rgba(16, 185, 129, 0.12) 0%, transparent 50%), radial-gradient(ellipse at 50% 50%, rgba(52, 211, 153, 0.08) 0%, transparent 60%), linear-gradient(135deg, #f0fdf4 0%, #dcfce7 25%, #bbf7d0 50%, #86efac 75%, #4ade80 100%)',
            category: 'system'
        },
        {
            id: 'default-bg-5',
            name: '晚霞橙红',
            gradient: 'radial-gradient(ellipse at 20% 20%, rgba(220, 38, 38, 0.15) 0%, transparent 50%), radial-gradient(ellipse at 80% 80%, rgba(249, 115, 22, 0.12) 0%, transparent 50%), radial-gradient(ellipse at 50% 50%, rgba(239, 68, 68, 0.08) 0%, transparent 60%), linear-gradient(135deg, #fef2f2 0%, #fee2e2 25%, #fecaca 50%, #fca5a5 75%, #f87171 100%)',
            category: 'system'
        },
        {
            id: 'default-bg-6',
            name: '极光幻境',
            gradient: 'radial-gradient(ellipse at 30% 20%, rgba(126, 34, 206, 0.15) 0%, transparent 50%), radial-gradient(ellipse at 70% 80%, rgba(34, 197, 94, 0.12) 0%, transparent 50%), radial-gradient(ellipse at 50% 50%, rgba(16, 185, 129, 0.1) 0%, transparent 60%), linear-gradient(135deg, #faf5ff 0%, #f3e8ff 33%, #dcfce7 66%, #ecfeff 100%)',
            category: 'system'
        },
        {
            id: 'default-bg-7',
            name: '星空夜曲',
            gradient: 'radial-gradient(ellipse at 20% 30%, rgba(30, 27, 75, 0.4) 0%, transparent 50%), radial-gradient(ellipse at 80% 70%, rgba(120, 119, 198, 0.3) 0%, transparent 50%), radial-gradient(ellipse at 50% 50%, rgba(67, 56, 202, 0.2) 0%, transparent 60%), linear-gradient(135deg, #1e1b4b 0%, #312e81 25%, #4c1d95 50%, #6366f1 75%, #8b5cf6 100%)',
            category: 'system'
        },
        {
            id: 'default-bg-8',
            name: '纯净白蓝',
            gradient: 'radial-gradient(ellipse at 30% 20%, rgba(59, 130, 246, 0.1) 0%, transparent 50%), radial-gradient(ellipse at 70% 80%, rgba(14, 165, 233, 0.08) 0%, transparent 50%), radial-gradient(ellipse at 50% 50%, rgba(56, 189, 248, 0.06) 0%, transparent 60%), linear-gradient(135deg, #ffffff 0%, #eff6ff 25%, #dbeafe 50%, #bfdbfe 75%, #93c5fd 100%)',
            category: 'system'
        },
        {
            id: 'default-bg-9',
            name: '玫瑰金粉',
            gradient: 'radial-gradient(ellipse at 20% 20%, rgba(244, 114, 182, 0.15) 0%, transparent 50%), radial-gradient(ellipse at 80% 80%, rgba(219, 39, 119, 0.12) 0%, transparent 50%), radial-gradient(ellipse at 50% 50%, rgba(236, 72, 153, 0.08) 0%, transparent 60%), linear-gradient(135deg, #fff1f2 0%, #ffe4e6 25%, #fecdd3 50%, #fda4af 75%, #fb7185 100%)',
            category: 'system'
        },
        {
            id: 'dynamic-bg-1',
            name: '动态流光',
            gradient: 'linear-gradient(-45deg, #ee7752, #e73c7e, #23a6d5, #23d5ab)',
            backgroundSize: '400% 400%',
            animation: 'gradientShift 15s ease infinite',
            isDynamic: true,
            category: 'special',
            locked: true,
            isObsoleteUnlock: true
        },
        {
            id: 'mail-bg-1',
            name: '鎏金幻彩',
            gradient: 'radial-gradient(circle at 10% 20%, rgba(255, 223, 0, 0.2) 0%, transparent 35%), radial-gradient(circle at 90% 80%, rgba(139, 92, 246, 0.18) 0%, transparent 40%), radial-gradient(circle at 50% 50%, rgba(251, 146, 60, 0.15) 0%, transparent 50%), radial-gradient(circle at 30% 70%, rgba(236, 72, 153, 0.12) 0%, transparent 45%), radial-gradient(circle at 70% 30%, rgba(59, 130, 246, 0.1) 0%, transparent 40%), linear-gradient(135deg, #0f0f1a 0%, #1a1a2e 20%, #16213e 40%, #0f3460 60%, #533483 80%, #e94560 100%)',
            category: 'special',
            locked: true,
            unlockType: 'mail',
            unlockSource: 'test_mail_001'
        },
        {
            id: 'monthly-bg-july',
            name: '七月流火',
            gradient: 'radial-gradient(circle at 15% 15%, rgba(255, 200, 50, 0.3) 0%, transparent 40%), radial-gradient(circle at 85% 85%, rgba(255, 100, 50, 0.25) 0%, transparent 45%), radial-gradient(circle at 50% 50%, rgba(255, 150, 0, 0.2) 0%, transparent 55%), radial-gradient(circle at 30% 70%, rgba(255, 230, 100, 0.15) 0%, transparent 50%), radial-gradient(circle at 70% 30%, rgba(255, 80, 80, 0.15) 0%, transparent 50%), linear-gradient(135deg, #fff7ed 0%, #ffedd5 15%, #fed7aa 30%, #fdba74 45%, #fb923c 60%, #f97316 75%, #ea580c 90%, #c2410c 100%)',
            backgroundSize: '200% 200%',
            animation: 'monthlyShift 20s ease infinite',
            isDynamic: true,
            category: 'special',
            locked: true,
            unlockType: 'mail',
            unlockSource: 'monthly_mail_july',
            showDate: true,
            dateText: '2026.07',
            particles: true
        },
        {
            id: 'monthly-bg-august',
            name: '八月鎏金',
            gradient: 'radial-gradient(circle at 12% 18%, rgba(218, 165, 32, 0.35) 0%, transparent 40%), radial-gradient(circle at 88% 82%, rgba(255, 140, 0, 0.25) 0%, transparent 45%), radial-gradient(circle at 50% 50%, rgba(255, 215, 0, 0.2) 0%, transparent 55%), radial-gradient(circle at 28% 72%, rgba(139, 90, 43, 0.18) 0%, transparent 50%), radial-gradient(circle at 72% 28%, rgba(46, 139, 142, 0.12) 0%, transparent 45%), linear-gradient(135deg, #1a0f00 0%, #2d1810 15%, #4a2c1a 30%, #8b6914 45%, #b8860b 55%, #daa520 65%, #cd853f 75%, #6b4423 85%, #2e2e2e 100%)',
            backgroundSize: '300% 300%',
            animation: 'augustShift 18s ease infinite',
            isDynamic: true,
            category: 'special',
            locked: true,
            unlockType: 'mail',
            unlockSource: 'monthly_mail_august',
            showDate: true,
            dateText: '2026.08',
            particles: true
        },
        {
            id: 'monthly-bg-september',
            name: '九月月华',
            gradient: 'radial-gradient(circle at 20% 15%, rgba(170, 200, 255, 0.28) 0%, transparent 40%), radial-gradient(circle at 85% 80%, rgba(255, 220, 150, 0.22) 0%, transparent 45%), radial-gradient(circle at 55% 45%, rgba(220, 235, 255, 0.16) 0%, transparent 50%), radial-gradient(circle at 10% 75%, rgba(110, 120, 220, 0.2) 0%, transparent 50%), radial-gradient(circle at 78% 25%, rgba(255, 190, 130, 0.14) 0%, transparent 45%), linear-gradient(135deg, #0a0e23 0%, #131a3a 15%, #1c2750 30%, #2b3a6b 45%, #46588f 60%, #6f81b0 75%, #a5b4d8 88%, #3d4c7d 100%)',
            backgroundSize: '300% 300%',
            animation: 'septemberShift 22s ease infinite',
            isDynamic: true,
            category: 'special',
            locked: true,
            unlockType: 'mail',
            unlockSource: 'monthly_mail_september',
            showDate: true,
            dateText: '2026.09',
            particles: true
        },
        {
            id: 'monthly-bg-october',
            name: '十月枫华',
            gradient: 'radial-gradient(circle at 18% 18%, rgba(255, 170, 80, 0.28) 0%, transparent 40%), radial-gradient(circle at 82% 78%, rgba(220, 70, 60, 0.26) 0%, transparent 45%), radial-gradient(circle at 55% 40%, rgba(255, 210, 130, 0.18) 0%, transparent 50%), radial-gradient(circle at 12% 78%, rgba(150, 40, 70, 0.22) 0%, transparent 50%), radial-gradient(circle at 75% 22%, rgba(240, 130, 50, 0.16) 0%, transparent 45%), linear-gradient(135deg, #1f0809 0%, #3d1012 15%, #6b1f16 30%, #9c3a1c 45%, #c96a24 60%, #e89a3c 72%, #a64826 88%, #401718 100%)',
            backgroundSize: '300% 300%',
            animation: 'octoberShift 21s ease infinite',
            isDynamic: true,
            category: 'special',
            locked: true,
            unlockType: 'mail',
            unlockSource: 'monthly_mail_october',
            showDate: true,
            dateText: '2026.10',
            particles: true
        },
        {
            id: 'monthly-bg-november',
            name: '十一月霜宵',
            gradient: 'radial-gradient(circle at 22% 18%, rgba(150, 190, 220, 0.28) 0%, transparent 40%), radial-gradient(circle at 80% 76%, rgba(120, 155, 195, 0.24) 0%, transparent 45%), radial-gradient(circle at 50% 42%, rgba(200, 175, 110, 0.14) 0%, transparent 50%), radial-gradient(circle at 12% 72%, rgba(75, 95, 135, 0.22) 0%, transparent 50%), radial-gradient(circle at 76% 24%, rgba(165, 145, 95, 0.12) 0%, transparent 45%), linear-gradient(135deg, #0c1320 0%, #141e2c 15%, #1d2b3a 30%, #2a3d4c 45%, #445566 60%, #687888 72%, #8a8068 88%, #2a2a28 100%)',
            backgroundSize: '300% 300%',
            animation: 'novemberShift 23s ease infinite',
            isDynamic: true,
            category: 'special',
            locked: true,
            unlockType: 'mail',
            unlockSource: 'monthly_mail_november',
            showDate: true,
            dateText: '2026.11',
            particles: true
        },
        {
            id: 'monthly-bg-december',
            name: '十二月雪境',
            gradient: 'radial-gradient(circle at 20% 16%, rgba(150, 200, 255, 0.30) 0%, transparent 38%), radial-gradient(circle at 82% 78%, rgba(245, 250, 255, 0.22) 0%, transparent 42%), radial-gradient(circle at 58% 38%, rgba(120, 230, 210, 0.18) 0%, transparent 48%), radial-gradient(circle at 12% 74%, rgba(90, 120, 190, 0.24) 0%, transparent 50%), radial-gradient(circle at 74% 22%, rgba(200, 220, 255, 0.16) 0%, transparent 45%), linear-gradient(135deg, #050a18 0%, #0a1428 15%, #12233d 30%, #1b3550 45%, #2b4d6b 60%, #46708f 72%, #7fa8c6 86%, #12213a 100%)',
            backgroundSize: '300% 300%',
            animation: 'decemberShift 24s ease infinite',
            isDynamic: true,
            category: 'special',
            locked: true,
            unlockType: 'mail',
            unlockSource: 'monthly_mail_december',
            showDate: true,
            dateText: '2026.12',
            particles: true
        },
        {
            id: 'monthly-bg-january-2027',
            name: '新岁晨光',
            gradient: 'radial-gradient(circle at 18% 20%, rgba(255, 200, 120, 0.30) 0%, transparent 40%), radial-gradient(circle at 82% 78%, rgba(255, 90, 110, 0.26) 0%, transparent 45%), radial-gradient(circle at 55% 40%, rgba(255, 230, 180, 0.18) 0%, transparent 50%), radial-gradient(circle at 12% 78%, rgba(90, 140, 230, 0.20) 0%, transparent 50%), radial-gradient(circle at 76% 24%, rgba(255, 170, 90, 0.16) 0%, transparent 45%), linear-gradient(135deg, #1a0a12 0%, #2b0f1c 15%, #481a26 30%, #6e2a2b 45%, #a34a32 60%, #d97a45 72%, #f2b566 86%, #7a2f35 100%)',
            backgroundSize: '300% 300%',
            animation: 'januaryShift 26s ease infinite',
            isDynamic: true,
            category: 'special',
            locked: true,
            unlockType: 'mail',
            unlockSource: 'monthly_mail_january_2027',
            showDate: true,
            dateText: '2027.01',
            particles: true
        },
        {
            id: 'bg-3d-space',
            name: '3D太空遨游',
            gradient: 'radial-gradient(ellipse at 50% 50%, #1a1a3e 0%, #0f0c29 50%, #050510 100%)',
            category: 'special',
            locked: true,
            is3D: true,
            unlockType: 'event',
            unlockSource: 'center_002'
        },
        {
            id: 'pass-bg-s1-120',
            name: '赛季顶点',
            gradient: 'linear-gradient(180deg, #2a1150 0%, #1a0b36 45%, #0c0618 100%)',
            backgroundSize: '300% 300%',
            animation: 'passS1Shift 24s ease infinite',
            isDynamic: true,
            category: 'special',
            locked: true,
            unlockType: 'pass',
            unlockSource: 'pass_phase_120',
            showDate: true,
            dateText: 'S1 · 顶点',
            is3D: true
        },
        {
            // 第二赛季阶段奖励 120 级付费档位专属动态背景（明亮淡蓝主题）
            id: 'pass-bg-s2-120',
            name: '锚点起点',
            gradient: 'radial-gradient(circle at 22% 18%, rgba(111, 227, 255, 0.32) 0%, transparent 42%), radial-gradient(circle at 78% 76%, rgba(63, 155, 255, 0.30) 0%, transparent 46%), radial-gradient(circle at 52% 46%, rgba(216, 247, 255, 0.18) 0%, transparent 52%), linear-gradient(135deg, #061c30 0%, #0b2b46 24%, #11496b 46%, #1c6f9c 64%, #3aa7d8 82%, #9be7ff 100%)',
            backgroundSize: '300% 300%',
            animation: 'passS2Shift 22s ease infinite',
            isDynamic: true,
            category: 'special',
            locked: true,
            unlockType: 'pass',
            unlockSource: 'pass_bg_s2_120',
            showDate: true,
            dateText: 'S2 · 锚点',
            is3D: true
        },
        {
            // 2027 新年签到第 5 天限定 3D 动态壁纸（新年金红主题）
            id: 'bg-3d-newyear-2027',
            name: '2027·新元流光',
            gradient: 'radial-gradient(ellipse at 50% 65%, #2a1020 0%, #140b1f 55%, #07040f 100%)',
            category: 'special',
            locked: true,
            is3D: true,
            unlockType: 'event',
            unlockSource: 'center_newyear_2027'
        }
    ];
    
    var selectedDefaultBackground = null;
    
    function openDefaultBackgroundModal() {
        var modal = asGetById('defaultBackgroundModal');
        if (modal) {
            modal.classList.add('show');
            selectedDefaultBackground = null;
            renderDefaultBackgrounds();
            updateDefaultBgConfirmButtonState();
        }
    }
    
    function closeDefaultBackgroundModal() {
        var modal = asGetById('defaultBackgroundModal');
        if (modal) {
            modal.classList.remove('show');
            selectedDefaultBackground = null;
        }
    }
    
    function getUserStoragePrefix() {
        var currentUser = localStorage.getItem('currentUser');
        if (currentUser) {
            try {
                var user = JSON.parse(currentUser);
                return user.username ? user.username + '_' : '';
            } catch(e) {
                return '';
            }
        }
        return '';
    }
    
    function getUserStorageKey(baseKey) {
        return getUserStoragePrefix() + baseKey;
    }
    
    function isBackgroundUnlocked(background) {
        if (!background.locked) return true;
        
        var unlockedIds = JSON.parse(localStorage.getItem(getUserStorageKey('unlockedBackgroundIds')) || '[]');
        if (unlockedIds.includes(background.id)) return true;
        
        if (background.unlockType === 'mail') {
            var history = JSON.parse(localStorage.getItem(getUserStorageKey('mailHistory')) || '[]');
            return history.some(function(item) {
                return item.id === background.unlockSource;
            });
        }
        
        if (background.unlockCode) {
            if (localStorage.getItem(getUserStorageKey('unlockedBackgrounds')) === 'true') return true;
        }
        
        // 兼容逻辑：动态流光背景旧用户通过测试兑换码解锁过（旧存储键）
        if (background.id === 'dynamic-bg-1') {
            if (localStorage.getItem(getUserStorageKey('unlockedBackgrounds')) === 'true') return true;
        }
        
        return false;
    }
    
    function renderDefaultBackgrounds() {
        var grid = asGetById('defaultBackgroundGrid');
        if (!grid) return;
        
        grid.innerHTML = '';
        
        var systemBackgrounds = defaultBackgrounds.filter(function(bg) { return bg.category === 'system'; });
        var specialBackgrounds = defaultBackgrounds.filter(function(bg) { return bg.category === 'special'; });
        
        var savedCollapsedState = JSON.parse(localStorage.getItem('backgroundCategoryCollapsed') || '{}');
        
        function createCategorySection(title, icon, category, backgrounds) {
            if (backgrounds.length === 0) return;
            
            var isCollapsed = savedCollapsedState[category] === true;
            
            var sectionTitle = document.createElement('div');
            sectionTitle.className = 'background-category-title' + (isCollapsed ? ' collapsed' : '');
            sectionTitle.setAttribute('data-category', category);
            
            var infoIcon = category === 'special' 
                ? '<span class="background-info-icon"><i class="fas fa-info-circle"></i><span class="background-info-tooltip">该类别是通过邮件、兑换码、活动中心等获取的背景</span></span>' 
                : '';
            
            sectionTitle.innerHTML = '<span class="category-icon"><i class="fas fa-' + icon + '"></i></span><span>' + title + '</span>' + infoIcon + '<button class="background-category-toggle"><i class="fas fa-chevron-down"></i></button>';
            
            var contentContainer = document.createElement('div');
            contentContainer.className = 'background-category-content';
            
            backgrounds.forEach(function(background) {
                var item = createBackgroundItem(background);
                contentContainer.appendChild(item);
            });
            
            sectionTitle.addEventListener('click', function() {
                var isCurrentlyCollapsed = sectionTitle.classList.contains('collapsed');
                
                if (isCurrentlyCollapsed) {
                    contentContainer.style.maxHeight = contentContainer.scrollHeight + 'px';
                    sectionTitle.classList.remove('collapsed');
                    
                    setTimeout(function() {
                        contentContainer.style.maxHeight = '';
                    }, 300);
                } else {
                    contentContainer.style.maxHeight = contentContainer.scrollHeight + 'px';
                    
                    setTimeout(function() {
                        sectionTitle.classList.add('collapsed');
                        contentContainer.style.maxHeight = '';
                    }, 50);
                }
                
                savedCollapsedState[category] = !isCurrentlyCollapsed;
                localStorage.setItem('backgroundCategoryCollapsed', JSON.stringify(savedCollapsedState));
            });
            
            grid.appendChild(sectionTitle);
            grid.appendChild(contentContainer);
        }
        
        function createBackgroundItem(background) {
            var isUnlocked = isBackgroundUnlocked(background);
            var item = document.createElement('div');
            item.className = 'preset-background-item' + (selectedDefaultBackground && selectedDefaultBackground.id === background.id ? ' selected' : '') + (!isUnlocked ? ' locked' : '') + (background.particles ? ' has-particles' : '');
            item.setAttribute('data-id', background.id);
            item.setAttribute('data-name', background.name);
            item.setAttribute('data-gradient', background.gradient);
            
            var gradientStyle = background.isDynamic 
                ? 'background: ' + background.gradient + '; background-size: ' + background.backgroundSize + '; animation: ' + background.animation + ';' 
                : 'background: ' + background.gradient + ';';
            
            var dateHtml = background.showDate && background.dateText 
                ? '<div class="background-date-display">' + background.dateText + '</div>' 
                : '';
            
            var particlesHtml = background.particles 
                ? '<div class="background-particles"><div class="particle p1"></div><div class="particle p2"></div><div class="particle p3"></div><div class="particle p4"></div><div class="particle p5"></div><div class="particle p6"></div></div>' 
                : '';
            
            // 3D 背景优先显示「3D动态背景」标签，其余动态背景显示「动态背景」
            var dynamicBadge = background.is3D
                ? '<div class="background-dynamic-badge">3D动态背景</div>'
                : (background.isDynamic ? '<div class="background-dynamic-badge">动态背景</div>' : '');
            
            item.innerHTML = `
                <div class="default-bg-gradient" style="${gradientStyle}"></div>
                ${dateHtml}
                ${particlesHtml}
                ${dynamicBadge}
                <div class="preset-background-name">${background.name}</div>
                ${!isUnlocked ? '<div class="background-lock-overlay"><i class="fas fa-lock"></i></div>' : ''}
                ${selectedDefaultBackground && selectedDefaultBackground.id === background.id ? '<div class="preset-background-check"><i class="fas fa-check"></i></div>' : ''}
            `;
            
            item.addEventListener('click', function() {
                toggleDefaultBackgroundSelection(background);
            });
            
            return item;
        }
        
        createCategorySection('系统默认', 'star', 'system', systemBackgrounds);
        createCategorySection('特殊获取', 'gift', 'special', specialBackgrounds);
    }
    
    function toggleDefaultBackgroundSelection(background) {
        var isUnlocked = isBackgroundUnlocked(background);
        
        if (!isUnlocked) {
            var unlockMethod = '';
            if (typeof isShopSpecialOnSale === 'function' && isShopSpecialOnSale('background', background.id)) {
                // 该背景正在商店售卖中，优先提示商店购买
                unlockMethod = '解锁方式：通过商店购买获取';
            } else if (background.isObsoleteUnlock) {
                unlockMethod = '解锁方式：该背景已无法获取，测试用兑换码已失效';
            } else if (background.unlockType === 'mail') {
                unlockMethod = '解锁方式：通过邮件获取';
            } else if (background.unlockType === 'event') {
                unlockMethod = '解锁方式：通过活动中心获取';
            } else {
                unlockMethod = '解锁方式：通过兑换码获取';
            }
            showToast({
                type: 'warning',
                title: '该背景未解锁',
                message: unlockMethod
            });
            return;
        }
        
        var previousSelected = asQuery('#defaultBackgroundGrid .preset-background-item.selected');
        if (previousSelected) {
            previousSelected.classList.remove('selected');
            var checkIcon = previousSelected.querySelector('.preset-background-check');
            if (checkIcon) {
                checkIcon.remove();
            }
        }
        
        if (selectedDefaultBackground && selectedDefaultBackground.id === background.id) {
            selectedDefaultBackground = null;
        } else {
            selectedDefaultBackground = background;
            var currentItem = asQuery('#defaultBackgroundGrid .preset-background-item[data-id="' + background.id + '"]');
            if (currentItem) {
                currentItem.classList.add('selected');
                var checkDiv = document.createElement('div');
                checkDiv.className = 'preset-background-check';
                checkDiv.innerHTML = '<i class="fas fa-check"></i>';
                currentItem.appendChild(checkDiv);
            }
        }
        
        updateDefaultBgConfirmButtonState();
    }
    
    function updateDefaultBgConfirmButtonState() {
        var confirmBtn = asGetById('confirmDefaultBgBtn');
        if (confirmBtn) {
            confirmBtn.disabled = !selectedDefaultBackground;
        }
    }
    
    function confirmDefaultBackground() {
        if (!selectedDefaultBackground) return;
        
        var gradient = selectedDefaultBackground.gradient;
        var name = selectedDefaultBackground.name;
        
        var defaultBgSettings = {
            type: 'gradient',
            gradient: gradient,
            name: name,
            backgroundId: selectedDefaultBackground.id
        };
        
        if (selectedDefaultBackground.isDynamic) {
            defaultBgSettings.isDynamic = true;
            if (selectedDefaultBackground.backgroundSize) {
                defaultBgSettings.backgroundSize = selectedDefaultBackground.backgroundSize;
            }
            if (selectedDefaultBackground.animation) {
                defaultBgSettings.animation = selectedDefaultBackground.animation;
            }
            if (selectedDefaultBackground.particles) {
                defaultBgSettings.particles = true;
            }
        }

        if (selectedDefaultBackground.is3D) {
            defaultBgSettings.is3D = true;
        }
        
        localStorage.setItem('defaultBackgroundGradient', JSON.stringify(defaultBgSettings));
        
        localStorage.removeItem('customBackground');
        
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
        var userIndex = users.findIndex(function(u) {
            return u.username === currentUser.username;
        });
        
        if (userIndex !== -1) {
            if (users[userIndex].userProfile && users[userIndex].userProfile.background) {
                delete users[userIndex].userProfile.background;
                localStorage.setItem('registeredUsers', JSON.stringify(users));
            }
        }
        
        resetToDefaultBackground();
        
        closeDefaultBackgroundModal();
        
        showAlert('默认背景已更新为 "' + name + '"');
    }
    
    function checkOfflineModeAndDisableFeatures() {
        var isOfflineMode = localStorage.getItem('offlineMode') === 'true';
        
        if (!isOfflineMode) {
            return;
        }
        
        var offlineModeTag = asGetById('accountOfflineModeTag');
        if (offlineModeTag) {
            offlineModeTag.style.display = 'inline-flex';
        }
        
        var accountSection = asGetById('section-account');
        var securitySection = asGetById('section-security');
        var achievementsSection = asGetById('section-achievements');
        var devicesSection = asGetById('section-devices');
        var advancedSection = asGetById('section-advanced');
        var accountManagementSection = asGetById('section-account-management');
        
        function disableElement(element, disabledClass) {
            if (!element) return;
            
            var buttons = element.querySelectorAll('button, input[type="button"], input[type="submit"], .two-factor-btn, .game-selector-btn');
            buttons.forEach(function(btn) {
                btn.disabled = true;
                btn.style.opacity = '0.5';
                btn.style.cursor = 'not-allowed';
                btn.title = '离线模式下不可用';
            });
            
            var inputs = element.querySelectorAll('input:not([readonly]):not([type="checkbox"]):not([type="radio"]), textarea, select');
            inputs.forEach(function(input) {
                input.disabled = true;
                input.style.opacity = '0.5';
                input.style.cursor = 'not-allowed';
            });
            
            var checkboxes = element.querySelectorAll('input[type="checkbox"], input[type="radio"]');
            checkboxes.forEach(function(checkbox) {
                checkbox.disabled = true;
                checkbox.style.cursor = 'not-allowed';
            });
            
            var links = element.querySelectorAll('a');
            links.forEach(function(link) {
                link.style.pointerEvents = 'none';
                link.style.opacity = '0.5';
            });
        }
        
        disableElement(accountSection);
        disableElement(securitySection);
        disableElement(achievementsSection);
        disableElement(devicesSection);
        
        if (advancedSection) {
            var presetBackgroundBtn = asGetById('presetBackgroundBtn');
            if (presetBackgroundBtn) {
                presetBackgroundBtn.disabled = true;
                presetBackgroundBtn.style.opacity = '0.5';
                presetBackgroundBtn.style.cursor = 'not-allowed';
                presetBackgroundBtn.title = '离线模式下不可用';
            }
        }
        
        if (accountManagementSection) {
            var dataManagementCards = accountManagementSection.querySelectorAll('.section-card');
            dataManagementCards.forEach(function(card) {
                var cardHeader = card.querySelector('.card-header');
                var cardTitle = cardHeader ? cardHeader.querySelector('h3') : null;
                if (cardTitle && cardTitle.textContent === '数据管理') {
                    disableElement(card);
                }
            });
            
            var dangerZoneCards = accountManagementSection.querySelectorAll('.section-card');
            dangerZoneCards.forEach(function(card) {
                var cardHeader = card.querySelector('.card-header');
                var cardTitle = cardHeader ? cardHeader.querySelector('h3') : null;
                if (cardTitle && cardTitle.textContent === '危险区域') {
                    disableElement(card);
                }
            });
        }
        
        showAlert('当前为离线模式，部分功能已禁用');
    }
    
    // 绑定简约设计顶部导航栏事件
    function bindMinimalistSettingsNav(currentUser) {
        // 同步用户信息到顶部导航栏
        var uiMinUsername = asGetById('uiMinUsername');
        var uiMinUserId = asGetById('uiMinUserId');
        var uiMinDropdownUsername = asGetById('uiMinDropdownUsername');
        var uiMinDropdownUserid = asGetById('uiMinDropdownUserid');
        var uiMinLevelBadge = asGetById('uiMinLevelBadge');
        var uiMinDropdownLevel = asGetById('uiMinDropdownLevel');
        
        if (uiMinUsername && currentUser && currentUser.username) {
            uiMinUsername.textContent = currentUser.username;
        }
        if (uiMinUserId && currentUser) {
            uiMinUserId.textContent = 'ID: ' + (currentUser.userId || '---');
        }
        if (uiMinDropdownUsername && currentUser && currentUser.username) {
            uiMinDropdownUsername.textContent = currentUser.username;
        }
        if (uiMinDropdownUserid && currentUser) {
            uiMinDropdownUserid.textContent = 'ID: ' + (currentUser.userId || '---');
        }
        if (uiMinLevelBadge && currentUser) {
            var lvl = currentUser.level;
            if (!lvl) {
                var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
                var fullUser = users.find(function(u) { return u.username === currentUser.username; });
                lvl = fullUser && fullUser.gameData ? fullUser.gameData.level : 1;
            }
            uiMinLevelBadge.textContent = lvl || 1;
        }
        if (uiMinDropdownLevel && currentUser) {
            var ddLvl = currentUser.level;
            if (!ddLvl) {
                var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
                var fullUser = users.find(function(u) { return u.username === currentUser.username; });
                ddLvl = fullUser && fullUser.gameData ? fullUser.gameData.level : 1;
            }
            uiMinDropdownLevel.textContent = ddLvl || 1;
        }
        
        // 返回按钮
        var backBtn = asGetById('uiMinBackBtn');
        if (backBtn) {
            backBtn.addEventListener('click', function() {
                goBack();
            });
        }
        
        // 多级下拉菜单 - hover展开
        asQueryAll('#uiMinTopnav .ui-min-dropdown-menu').forEach(function(menu) {
            var navItem = menu.querySelector('.ui-min-nav-item');
            
            navItem.addEventListener('click', function(e) {
                e.stopPropagation();
                // 关闭其他打开的菜单
                asQueryAll('#uiMinTopnav .ui-min-dropdown-menu.open').forEach(function(m) {
                    if (m !== menu) m.classList.remove('open');
                });
                menu.classList.toggle('open');
            });
            
            // 点击菜单项时关闭菜单
            menu.querySelectorAll('.ui-min-dropdown-item').forEach(function(item) {
                item.addEventListener('click', function(e) {
                    e.stopPropagation();
                    var nav = this.getAttribute('data-nav');
                    
                    // 更新所有导航项的active状态
                    updateNavActiveState(nav);
                    
                    // 关闭菜单
                    menu.classList.remove('open');
                    
                    // 切换section
                    switchSection(nav);
                    
                    // 更新侧边栏active状态
                    updateSidebarActive(nav);
                });
            });
        });
        
        // 直接导航项点击（实验室/实验性功能）
        asQueryAll('#uiMinTopnav .ui-min-nav-item[data-nav]').forEach(function(item) {
            item.addEventListener('click', function() {
                var nav = this.getAttribute('data-nav');
                
                // 关闭所有打开的下拉菜单
                asQueryAll('#uiMinTopnav .ui-min-dropdown-menu.open').forEach(function(m) {
                    m.classList.remove('open');
                });
                
                // 实验性功能特殊处理
                if (nav === 'experimental') {
                    var isDisabled = localStorage.getItem('experimentalFeaturesDisabled') === 'true';
                    var hasRead = localStorage.getItem('experimentalWarningRead') === 'true';
                    
                    if (isDisabled || !hasRead) {
                        showExperimentalWarningModal();
                        return;
                    }
                }
                
                // 更新active状态
                updateNavActiveState(nav);
                
                // 切换section
                switchSection(nav);
                
                // 更新侧边栏active状态
                updateSidebarActive(nav);
            });
        });
        
        // 点击页面其他地方关闭下拉菜单
        document.addEventListener('click', function(e) {
            if (!e.target.closest('#uiMinTopnav')) {
                asQueryAll('#uiMinTopnav .ui-min-dropdown-menu.open').forEach(function(m) {
                    m.classList.remove('open');
                });
            }
        });
        
        // 更新导航栏active状态
        function updateNavActiveState(nav) {
            var oldActiveNavItem = asQuery('#uiMinTopnav .ui-min-nav-item.active');
            var oldActiveDropdownItem = asQuery('#uiMinTopnav .ui-min-dropdown-item.active');
            var oldActiveDropdownMenu = asQuery('#uiMinTopnav .ui-min-dropdown-menu.active');

            if (oldActiveNavItem) {
                oldActiveNavItem.classList.add('animating-out');
                setTimeout(function() {
                    oldActiveNavItem.classList.remove('active');
                    oldActiveNavItem.classList.remove('animating-out');
                }, 320);
            } else {
                asQueryAll('#uiMinTopnav .ui-min-nav-item').forEach(function(i) {
                    i.classList.remove('active');
                });
            }

            if (oldActiveDropdownItem) {
                setTimeout(function() {
                    oldActiveDropdownItem.classList.remove('active');
                }, 320);
            } else {
                asQueryAll('#uiMinTopnav .ui-min-dropdown-item').forEach(function(i) {
                    i.classList.remove('active');
                });
            }

            if (oldActiveDropdownMenu) {
                setTimeout(function() {
                    oldActiveDropdownMenu.classList.remove('active');
                    var navItem = oldActiveDropdownMenu.querySelector('.ui-min-nav-item');
                    if (navItem) {
                        navItem.classList.remove('active');
                        navItem.classList.remove('animating-out');
                    }
                }, 320);
            } else {
                asQueryAll('#uiMinTopnav .ui-min-dropdown-menu').forEach(function(i) {
                    i.classList.remove('active');
                });
            }
            
            // 查找并设置对应的active状态
            // 直接导航项
            var directItem = asQuery('#uiMinTopnav .ui-min-nav-item[data-nav="' + nav + '"]');
            if (directItem) {
                setTimeout(function() {
                    directItem.classList.add('active');
                }, 50);
                return;
            }
            
            // 下拉菜单项 - 需要同时设置父菜单的active状态
            var dropdownItem = asQuery('#uiMinTopnav .ui-min-dropdown-item[data-nav="' + nav + '"]');
            if (dropdownItem) {
                setTimeout(function() {
                    dropdownItem.classList.add('active');
                    var parentMenu = dropdownItem.closest('.ui-min-dropdown-menu');
                    if (parentMenu) {
                        parentMenu.classList.add('active');
                        var parentNavItem = parentMenu.querySelector('.ui-min-nav-item');
                        if (parentNavItem) {
                            setTimeout(function() {
                                parentNavItem.classList.add('active');
                            }, 50);
                        }
                    }
                }, 50);
            }
        }
        
        // 更新侧边栏active状态
        function updateSidebarActive(nav) {
            asQueryAll('.menu-item').forEach(function(item) {
                item.classList.remove('active');
                if (item.getAttribute('data-section') === nav) {
                    item.classList.add('active');
                }
            });
        }
        
        // 用户下拉框
        var userMenuBtn = asGetById('uiMinUserMenuBtn');
        var userDropdown = asGetById('uiMinUserDropdown');
        if (userMenuBtn && userDropdown) {
            userMenuBtn.addEventListener('click', function(e) {
                e.stopPropagation();
                userDropdown.classList.toggle('show');
                var isOpen = userDropdown.classList.contains('show');
                userMenuBtn.querySelector('i').className = isOpen ? 'fas fa-chevron-up' : 'fas fa-chevron-down';
            });
            
            document.addEventListener('click', function(e) {
                var userAreaEl = asGetById('uiMinUserArea');
                if (userDropdown.classList.contains('show') && 
                    !userDropdown.contains(e.target) && 
                    !userMenuBtn.contains(e.target) &&
                    !(userAreaEl && userAreaEl.contains(e.target))) {
                    userDropdown.classList.remove('show');
                    userMenuBtn.querySelector('i').className = 'fas fa-chevron-down';
                }
            });
        }
        
        // 下拉菜单项点击
        asQueryAll('#uiMinUserDropdown .ui-min-dropdown-item').forEach(function(item) {
            item.addEventListener('click', function() {
                var action = this.getAttribute('data-action');
                userDropdown.classList.remove('show');
                if (userMenuBtn) userMenuBtn.querySelector('i').className = 'fas fa-chevron-down';
                
                if (action === 'backToLogin') {
                    showConfirm('是否要退回至登录页？\n保持登录状态，仅返回登录页面', function() {
                        sessionStorage.removeItem('isInGameCenter');
                        window.location.href = asIndexHref();
                    });
                } else if (action === 'logout') {
                    showConfirm('是否要退出登录？\n退出后需要重新登录才能使用启动器', function() {
                        // 与主退出流程保持一致：同时清除快速登录凭据，
                        // 否则返回登录页后登录卡片仍保留之前账户的快速登录模式
                        localStorage.removeItem('currentUser');
                        localStorage.removeItem('rememberMe');
                        localStorage.removeItem('savedUsername');
                        localStorage.removeItem('savedPassword');
                        localStorage.removeItem('autoLogin');
                        localStorage.removeItem('currentUserAvatar');
                        localStorage.removeItem('skipSecurityVerify');
                        localStorage.removeItem('skipSecurityVerifyExpire');
                        sessionStorage.clear();
                        window.location.href = asIndexHref();
                    });
                }
            });
        });
    }
    
    function goBack() {
        var referrer = document.referrer;
        var previousPage = localStorage.getItem('previousPage');
        
        var homePage = '../html/homepage4.0.html';
        var loginPage = asIndexHref();
        
        if (referrer && (referrer.includes('homepage') || referrer.includes('index'))) {
            window.location.href = referrer;
        } else if (previousPage && previousPage.includes('index')) {
            window.location.href = previousPage;
            localStorage.removeItem('previousPage');
        } else if (sessionStorage.getItem('isInGameCenter') === 'true') {
            sessionStorage.removeItem('isInGameCenter');
            window.location.href = loginPage;
        } else {
            window.location.href = loginPage;
        }
    }
    
    // 外部链接确认弹窗（启动器统一弹窗样式）
    function showLeaveConfirmModal(url) {
        if (isAsEmbedded() && typeof window.showLeaveConfirmModal === 'function' && window.showLeaveConfirmModal !== showLeaveConfirmModal) {
            window.showLeaveConfirmModal(url);
            return;
        }
        var existingModal = asGetById('leaveConfirmModal');
        if (existingModal) {
            existingModal.remove();
        }

        var modal = document.createElement('div');
        modal.id = 'leaveConfirmModal';
        modal.className = 'custom-alert';

        modal.innerHTML =
            '<div class="ext-leave-card">' +
                '<div class="ext-leave-header">' +
                    '<h3><i class="fas fa-arrow-up-right-from-square"></i>即将离开 PRE Launcher</h3>' +
                    '<button type="button" class="ext-leave-close" id="leaveConfirmClose" title="关闭" aria-label="关闭"><i class="fas fa-times"></i></button>' +
                '</div>' +
                '<p class="ext-leave-subtitle">您即将离开 PRE Launcher，请注意您的账号和财产安全。</p>' +
                '<div class="ext-leave-url">' +
                    '<i class="fas fa-link"></i>' +
                    '<span class="ext-leave-url-label">跳转地址</span>' +
                    '<span class="ext-leave-url-text" id="leaveConfirmUrlText"></span>' +
                '</div>' +
                '<p class="ext-leave-tip"><i class="fas fa-shield-halved"></i>请确认跳转地址可信，谨防账号与财产损失</p>' +
                '<div class="ext-leave-buttons">' +
                    '<button type="button" class="ext-leave-btn ext-leave-cancel" id="leaveConfirmCancel">取消</button>' +
                    '<button type="button" class="ext-leave-btn ext-leave-ok" id="leaveConfirmOk"><i class="fas fa-arrow-up-right-from-square"></i>确认跳转</button>' +
                '</div>' +
            '</div>';

        // 以文本节点写入 URL，避免特殊字符破坏 HTML
        modal.querySelector('#leaveConfirmUrlText').textContent = url;

        var cancelBtn = modal.querySelector('#leaveConfirmCancel');
        var closeBtn = modal.querySelector('#leaveConfirmClose');
        var okBtn = modal.querySelector('#leaveConfirmOk');

        if (cancelBtn) {
            cancelBtn.addEventListener('click', closeLeaveConfirmModal);
        }
        if (closeBtn) {
            closeBtn.addEventListener('click', closeLeaveConfirmModal);
        }
        if (okBtn) {
            okBtn.addEventListener('click', function() {
                confirmLeave(url);
            });
        }
        // 点击遮罩空白处关闭
        modal.addEventListener('click', function(e) {
            if (e.target === modal) closeLeaveConfirmModal();
        });

        document.body.appendChild(modal);

        modal.style.display = 'flex';
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }
    
    function closeLeaveConfirmModal() {
        var modal = asGetById('leaveConfirmModal');
        if (modal) {
            modal.classList.remove('show');
            setTimeout(function() {
                modal.remove();
            }, 300);
        }
    }
    
    function confirmLeave(url) {
        closeLeaveConfirmModal();
        window.open(url, '_blank');
    }

    // ================= 更多主题弹窗 =================
    function openMoreThemesModal() {
        var modal = asGetById('moreThemesModal');
        if (!modal) return;
        updateMoreThemesSelected();
        modal.classList.add('show');
    }

    function closeMoreThemesModal() {
        var modal = asGetById('moreThemesModal');
        if (modal) {
            modal.classList.remove('show');
        }
    }

    function updateMoreThemesSelected() {
        // 读取当前主题并高亮对应卡片
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var currentTheme = null;
        var userIndex = users.findIndex(function(user) {
            return user.username === currentUser.username;
        });
        if (userIndex !== -1 && users[userIndex].userProfile) {
            currentTheme = users[userIndex].userProfile.theme;
        }

        asQueryAll('.more-theme-card').forEach(function(card) {
            if (card.getAttribute('data-theme') === currentTheme) {
                card.classList.add('selected');
            } else {
                card.classList.remove('selected');
            }
        });
    }

    function bindMoreThemesModal() {
        var modal = asGetById('moreThemesModal');
        if (!modal) return;

        var backdrop = asGetById('moreThemesBackdrop');
        var closeBtn = asGetById('moreThemesClose');
        var cancelBtn = asGetById('moreThemesCancel');

        if (backdrop) {
            backdrop.addEventListener('click', closeMoreThemesModal);
        }
        if (closeBtn) {
            closeBtn.addEventListener('click', closeMoreThemesModal);
        }
        if (cancelBtn) {
            cancelBtn.addEventListener('click', closeMoreThemesModal);
        }

        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape' && modal.classList.contains('show')) {
                closeMoreThemesModal();
            }
        });

        asQueryAll('.more-theme-card').forEach(function(card) {
            card.addEventListener('click', function(e) {
                if (e.target.closest('.more-theme-info-btn')) {
                    return;
                }
                
                var theme = this.getAttribute('data-theme');
                if (!theme) return;

                // 检查是否为禁用的毛玻璃主题
                if (card.classList.contains('more-theme-card-disabled')) {
                    showThemeNoticeModal('该主题优化中，暂不可使用，敬请谅解');
                    return;
                }



                // 立即更新选中态
                asQueryAll('.more-theme-card').forEach(function(c) {
                    c.classList.remove('selected');
                });
                this.classList.add('selected');

                // 应用主题
                setTheme(theme);

                // 短暂延迟后关闭弹窗，给用户看到选中态
                setTimeout(closeMoreThemesModal, 250);
            });
        });

        asQueryAll('.more-theme-info-btn').forEach(function(btn) {
            btn.addEventListener('click', function(e) {
                e.stopPropagation();
                var theme = this.getAttribute('data-theme');
                if (theme) {
                    showThemeVersionModal(theme);
                }
            });
        });
    }

    function showThemeVersionModal(themeName) {
        var modal = asGetById('themeVersionModal');
        if (!modal) return;

        var versionInfo = null;
        if (typeof getThemeVersionInfo === 'function') {
            versionInfo = getThemeVersionInfo(themeName);
        }

        asGetById('themeVersionNumber').textContent = versionInfo?.version || '未知';
        asGetById('themeReleaseDate').textContent = versionInfo?.releaseDate || '未知';
        asGetById('themeUpdateDate').textContent = versionInfo?.updateDate || '未知';
        asGetById('themeStatus').textContent = versionInfo?.status || '未知';

        var statusContainer = asGetById('themeStatusContainer');
        statusContainer.classList.remove('beta', 'optimizing', 'release');
        if (versionInfo?.status === '公开测试版') {
            statusContainer.classList.add('beta');
        } else if (versionInfo?.status === '停用优化中') {
            statusContainer.classList.add('optimizing');
        } else if (versionInfo?.status === '公开正式版') {
            statusContainer.classList.add('release');
        }

        modal.classList.add('show');
    }

    function closeThemeVersionModal() {
        var modal = asGetById('themeVersionModal');
        if (modal) {
            modal.classList.remove('show');
        }
    }

    function bindThemeVersionModal() {
        var modal = asGetById('themeVersionModal');
        if (!modal) return;

        var backdrop = asGetById('themeVersionBackdrop');
        var closeBtn = asGetById('themeVersionClose');
        var closeBtn2 = asGetById('themeVersionCloseBtn');

        if (backdrop) {
            backdrop.addEventListener('click', closeThemeVersionModal);
        }
        if (closeBtn) {
            closeBtn.addEventListener('click', closeThemeVersionModal);
        }
        if (closeBtn2) {
            closeBtn2.addEventListener('click', closeThemeVersionModal);
        }

        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape' && modal.classList.contains('show')) {
                closeThemeVersionModal();
            }
        });
    }

    function showThemeNoticeModal(message) {
        var noticeModal = document.createElement('div');
        noticeModal.id = 'themeNoticeModal';
        noticeModal.className = 'theme-notice-modal';
        noticeModal.innerHTML = `
            <div class="theme-notice-backdrop"></div>
            <div class="theme-notice-content">
                <div class="theme-notice-header">
                    <h3>提示</h3>
                </div>
                <div class="theme-notice-body">
                    <p>${message}</p>
                </div>
                <div class="theme-notice-footer">
                    <button id="themeNoticeOk" class="theme-notice-btn">确定</button>
                </div>
            </div>
        `;
        asAppendLayer(noticeModal);

        var backdrop = noticeModal.querySelector('.theme-notice-backdrop');
        var okBtn = noticeModal.querySelector('.theme-notice-btn');

        function closeModal() {
            noticeModal.remove();
        }

        backdrop.addEventListener('click', closeModal);
        okBtn.addEventListener('click', closeModal);

        setTimeout(function() {
            noticeModal.classList.add('show');
        }, 10);
    }

    // 拦截外部链接点击
    document.addEventListener('click', function(e) {
        var target = e.target;
        while (target && target !== document) {
            if (target.tagName === 'A' && target.getAttribute('target') === '_blank') {
                if (isAsEmbedded() && !(target.closest && target.closest('#accountSettingsRoot'))) {
                    break;
                }
                e.preventDefault();
                var href = target.getAttribute('href');
                if (href && (href.startsWith('http://') || href.startsWith('https://'))) {
                    showLeaveConfirmModal(href);
                    return;
                }
            }
            target = target.parentNode;
        }
    }, true);
    
    // 弹窗键盘快捷键支持
    function getVisibleModal() {
        var modals = [
            { id: 'alertModal', confirmBtn: 'asAlertConfirm', cancelBtn: null },
            { id: 'editModal', confirmBtn: 'editConfirm', cancelBtn: 'editCancel' },
            { id: 'bindModal', confirmBtn: 'bindConfirm', cancelBtn: 'bindCancel' },
            { id: 'deleteAccountConfirmModal', confirmBtn: 'deleteAccountConfirm', cancelBtn: 'deleteAccountCancel' },
            { id: 'logoutConfirmModal', confirmBtn: 'logoutConfirm', cancelBtn: 'logoutCancel' },
            { id: 'resetSettingsConfirmModal', confirmBtn: 'resetSettingsConfirm', cancelBtn: 'resetSettingsCancel' },
            { id: 'setNewPasswordModal', confirmBtn: 'setNewPasswordConfirm', cancelBtn: 'setNewPasswordCancel' },
            { id: 'passwordVerificationModal', confirmBtn: 'passwordVerificationConfirm', cancelBtn: 'passwordVerificationCancel' },
            { id: 'twoFactorAuthModal', confirmBtn: 'twoFactorAuthConfirm', cancelBtn: 'twoFactorAuthCancel' },
            { id: 'changeTwoFactorPinModal', confirmBtn: 'changeTwoFactorPinConfirm', cancelBtn: 'changeTwoFactorPinCancel' },
            { id: 'verifyTwoFactorPinModal', confirmBtn: 'verifyTwoFactorPinConfirm', cancelBtn: 'verifyTwoFactorPinCancel' },
            { id: 'updateSecurityQuestionsModal', confirmBtn: 'updateSecurityQuestionsConfirm', cancelBtn: 'updateSecurityQuestionsCancel' },
            { id: 'deleteAccountFinalConfirmModal', confirmBtn: 'deleteAccountFinalConfirm', cancelBtn: 'deleteAccountFinalCancel' },
            { id: 'termsAgreementModal', confirmBtn: null, cancelBtn: 'termsAgreementCancel', rejectBtn: 'termsAgreementReject' },
            { id: 'rejectTermsConfirmModal', confirmBtn: 'rejectTermsConfirm', cancelBtn: 'rejectTermsCancel' },
            { id: 'unbindConfirmModal', confirmBtn: 'unbindConfirm', cancelBtn: 'unbindCancel' },
            { id: 'devModePasswordModal', confirmBtn: 'devModePasswordConfirm', cancelBtn: 'devModePasswordCancel' },
            { id: 'devModeSuccessModal', confirmBtn: 'devModeSuccessOk', cancelBtn: null },
            { id: 'exitDevModeConfirmModal', confirmBtn: 'exitDevModeConfirm', cancelBtn: 'exitDevModeCancel' },
            { id: 'toggleAchievementsConfirmModal', confirmBtn: 'toggleAchievementsConfirm', cancelBtn: 'toggleAchievementsCancel' },
            { id: 'gpuAccelerationModal', confirmBtn: 'gpuAccelerationConfirm', cancelBtn: 'gpuAccelerationCancel' },
            { id: 'exportDataConfirmModal', confirmBtn: 'exportDataConfirm', cancelBtn: 'exportDataCancel' },
            { id: 'exportDataVerifyModal', confirmBtn: 'exportDataVerifyConfirm', cancelBtn: 'exportDataVerifyCancel' },
            { id: 'importDataModal', confirmBtn: 'importDataConfirm', cancelBtn: 'importDataCancel' },
            { id: 'presetBackgroundModal', confirmBtn: 'confirmPresetBtn', cancelBtn: 'cancelPresetBtn', closeBtn: 'closePresetModal' },
            { id: 'moreThemesModal', confirmBtn: null, cancelBtn: 'moreThemesCancel', closeBtn: 'moreThemesClose' },
            { id: 'themeVersionModal', confirmBtn: null, cancelBtn: null, closeBtn: 'themeVersionClose' },
            { id: 'leaveConfirmModal', confirmBtn: 'leaveConfirmOk', cancelBtn: 'leaveConfirmCancel' },
            { id: 'themeConfirmModal', confirmBtn: 'themeConfirmOk', cancelBtn: 'themeConfirmCancel' },
            { id: 'themeNoticeModal', confirmBtn: 'themeNoticeOk', cancelBtn: null }
        ];
        
        for (var i = 0; i < modals.length; i++) {
            var modalEl = asGetById(modals[i].id);
            if (modalEl) {
                if (isAsEmbedded()) {
                    var ownedBySettings = (modalEl.closest && (modalEl.closest('#accountSettingsRoot') || modalEl.closest('#asPortalRoot'))) ||
                        ['devModePasswordModal', 'devModeSuccessModal', 'exitDevModeConfirmModal', 'toggleAchievementsConfirmModal'].indexOf(modals[i].id) !== -1;
                    if (!ownedBySettings) continue;
                }
                var isVisible = modalEl.style.display === 'flex' || modalEl.classList.contains('show');
                if (isVisible) {
                    return {
                        element: modalEl,
                        info: modals[i]
                    };
                }
            }
        }
        
        return null;
    }
    
    function handleModalKeydown(e) {
        var visibleModal = getVisibleModal();
        if (!visibleModal) return;
        
        var info = visibleModal.info;
        
        if (e.key === 'Enter') {
            e.preventDefault();
            var confirmBtn = asGetById(info.confirmBtn);
            if (confirmBtn) {
                confirmBtn.click();
            } else if (info.rejectBtn) {
                var rejectBtn = asGetById(info.rejectBtn);
                if (rejectBtn) {
                    rejectBtn.click();
                }
            } else if (info.closeBtn) {
                var closeBtn = asGetById(info.closeBtn);
                if (closeBtn) {
                    closeBtn.click();
                }
            }
        } else if (e.key === 'Escape') {
            e.preventDefault();
            var cancelBtn = asGetById(info.cancelBtn);
            if (cancelBtn) {
                cancelBtn.click();
            } else if (info.closeBtn) {
                var closeBtn = asGetById(info.closeBtn);
                if (closeBtn) {
                    closeBtn.click();
                }
            } else if (info.confirmBtn) {
                var confirmBtn = asGetById(info.confirmBtn);
                if (confirmBtn) {
                    confirmBtn.click();
                }
            }
        }
    }
    
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' || e.key === 'Escape') {
            handleModalKeydown(e);
        }
    });
    
function bindEnhancedFeatureControls() {
    var stickyNotesToggle = asGetById('enableStickyNotes');
    if (stickyNotesToggle) {
        var isStickyNotesEnabled = localStorage.getItem('stickyNotesEnabled') === 'true';
        stickyNotesToggle.checked = isStickyNotesEnabled;
    }
    
    var weatherFeatureToggle = asGetById('enableWeatherFeature');
    if (weatherFeatureToggle) {
        var isWeatherFeatureEnabled = localStorage.getItem('weatherFeatureEnabled') === 'true';
        weatherFeatureToggle.checked = isWeatherFeatureEnabled;
    }
    
    var calendarToggle = asGetById('enableCalendar');
    if (calendarToggle) {
        var isCalendarEnabled = localStorage.getItem('calendarEnabled') === 'true';
        calendarToggle.checked = isCalendarEnabled;
    }
    
    var redeemCodeToggle = asGetById('enableRedeemCode');
    if (redeemCodeToggle) {
        var isRedeemCodeEnabled = localStorage.getItem('redeemCodeEnabled') === 'true';
        redeemCodeToggle.checked = isRedeemCodeEnabled;
    }

    var networkSpeedTestToggle = asGetById('enableNetworkSpeedTest');
    if (networkSpeedTestToggle) {
        var isNetworkSpeedTestFeatureEnabled = localStorage.getItem('networkSpeedTestEnabled') === 'true';
        networkSpeedTestToggle.checked = isNetworkSpeedTestFeatureEnabled;
    }
    
    var globalThemeColorPicker = asGetById('globalThemeColorPicker');
    if (globalThemeColorPicker) {
        var savedColor = localStorage.getItem('globalThemeColor');
        if (savedColor) {
            globalThemeColorPicker.value = savedColor;
        }
        globalThemeColorPicker.addEventListener('input', updateGlobalThemeColorPreview);
    }
    
    var applyGlobalThemeColorBtn = asGetById('applyGlobalThemeColor');
    if (applyGlobalThemeColorBtn) {
        applyGlobalThemeColorBtn.addEventListener('click', applyGlobalThemeColor);
    }
    
    var resetGlobalThemeColorBtn = asGetById('resetGlobalThemeColor');
    if (resetGlobalThemeColorBtn) {
        resetGlobalThemeColorBtn.addEventListener('click', resetGlobalThemeColor);
    }
    
    var enhancedFeaturesToggleBtn = asGetById('enhancedFeaturesToggleBtn');
    if (enhancedFeaturesToggleBtn) {
        enhancedFeaturesToggleBtn.addEventListener('click', toggleEnhancedFeatures);
    }
    
}
    // Only run account-settings specific UI updates on the account settings page
    if (isAccountSettingsPage) {
        updateGlobalThemeColorPreview();
        
        var savedGlobalThemeColor = localStorage.getItem('globalThemeColor');
        if (savedGlobalThemeColor) {
            applyGlobalThemeColorToPage(savedGlobalThemeColor);
        }
    }
    
    // Expose avatar functions for cross-page use
    window.saveAvatar = saveAvatar;
    window.showAvatarEditor = showAvatarEditor;
    window.handleAvatarUpload = handleAvatarUpload;
    window.syncAvatarToAllPages = syncAvatarToAllPages;
    window.closeAvatarEditor = closeAvatarEditor;
    window.saveEditedAvatar = saveEditedAvatar;
    window.updateAvatarDisplay = updateAvatarDisplay;
    window.updateSidebarAvatar = updateSidebarAvatar;
    } // end of initAccountSettings
})(); // end of IIFE

function toggleStickyNotes() {
    var enabled = document.getElementById('enableStickyNotes').checked;
    localStorage.setItem('stickyNotesEnabled', enabled ? 'true' : 'false');
    
    if (enabled) {
        showAlert('便签功能已启用，在登录页更多功能弹窗中可使用');
    } else {
        showAlert('便签功能已关闭');
    }
    
    if (typeof parent.updateEnhancedFeatureButtons === 'function') {
        parent.updateEnhancedFeatureButtons();
    }
}

function toggleWeatherFeature() {
    var enabled = document.getElementById('enableWeatherFeature').checked;
    localStorage.setItem('weatherFeatureEnabled', enabled ? 'true' : 'false');
    
    if (enabled) {
        showAlert('天气功能已启用，在登录页更多功能弹窗中可使用');
    } else {
        showAlert('天气功能已关闭');
    }
    
    if (typeof parent.updateEnhancedFeatureButtons === 'function') {
        parent.updateEnhancedFeatureButtons();
    }
}

function toggleCalendarFeature() {
    var enabled = document.getElementById('enableCalendar').checked;
    localStorage.setItem('calendarEnabled', enabled ? 'true' : 'false');
    
    if (enabled) {
        showAlert('日历功能已启用，在登录页更多功能弹窗中可使用');
    } else {
        showAlert('日历功能已关闭');
    }
    
    if (typeof parent.updateEnhancedFeatureButtons === 'function') {
        parent.updateEnhancedFeatureButtons();
    }
}

function toggleRedeemCodeFeature() {
    var enabled = document.getElementById('enableRedeemCode').checked;
    localStorage.setItem('redeemCodeEnabled', enabled ? 'true' : 'false');

    if (enabled) {
        showAlert('兑换码功能已启用，在登录页更多功能中可使用');
    } else {
        showAlert('兑换码功能已关闭');
    }

    if (typeof parent.updateEnhancedFeatureButtons === 'function') {
        parent.updateEnhancedFeatureButtons();
    }
}

function toggleNetworkSpeedTestFeature() {
    var enabled = document.getElementById('enableNetworkSpeedTest').checked;
    localStorage.setItem('networkSpeedTestEnabled', enabled ? 'true' : 'false');

    if (enabled) {
        showAlert('网络测速功能已启用，在登录页更多功能中可使用');
    } else {
        showAlert('网络测速功能已关闭');
    }

    if (typeof parent.updateEnhancedFeatureButtons === 'function') {
        parent.updateEnhancedFeatureButtons();
    }
}

function applyGlobalThemeColor() {
    var color = document.getElementById('globalThemeColorPicker').value;
    var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
    var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
    var userIndex = users.findIndex(function(user) {
        return user.username === currentUser.username;
    });
    
    if (userIndex !== -1) {
        if (!users[userIndex].userProfile) {
            users[userIndex].userProfile = {};
        }
        users[userIndex].userProfile.globalThemeColor = color;
        localStorage.setItem('registeredUsers', JSON.stringify(users));
    }
    
    localStorage.setItem('globalThemeColor', color);
    updateGlobalThemeColorPreview();
    applyGlobalThemeColorToPage(color);
    
    showAlert('全局主题颜色已应用');
    
    if (typeof parent.applyGlobalThemeColor === 'function') {
        parent.applyGlobalThemeColor();
    }
}

function resetGlobalThemeColor() {
    var defaultColor = '#d45d79';
    document.getElementById('globalThemeColorPicker').value = defaultColor;
    
    var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
    var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
    var userIndex = users.findIndex(function(user) {
        return user.username === currentUser.username;
    });
    
    if (userIndex !== -1) {
        if (!users[userIndex].userProfile) {
            users[userIndex].userProfile = {};
        }
        users[userIndex].userProfile.globalThemeColor = defaultColor;
        localStorage.setItem('registeredUsers', JSON.stringify(users));
    }
    
    localStorage.setItem('globalThemeColor', defaultColor);
    updateGlobalThemeColorPreview();
    applyGlobalThemeColorToPage(defaultColor);
    
    showAlert('全局主题颜色已重置为默认值');
    
    if (typeof parent.applyGlobalThemeColor === 'function') {
        parent.applyGlobalThemeColor();
    }
}

function updateGlobalThemeColorPreview() {
    var color = document.getElementById('globalThemeColorPicker').value;
    var preview = document.getElementById('globalThemeColorPreview');
    if (preview) {
        var colorBar = preview.querySelector('.preview-color-bar');
        var previewText = preview.querySelector('.preview-text');
        if (colorBar) {
            colorBar.style.background = 'linear-gradient(135deg, ' + color + ' 0%, ' + adjustColorBrightness(color, 20) + ' 100%)';
        }
        if (previewText) {
            previewText.style.color = color;
        }
    }
}

function adjustColorBrightness(color, percent) {
    var num = parseInt(color.replace('#', ''), 16);
    var amt = Math.round(2.55 * percent);
    var R = (num >> 16) + amt;
    var G = (num >> 8 & 0x00FF) + amt;
    var B = (num & 0x0000FF) + amt;
    return '#' + (0x1000000 +
        (R < 255 ? R < 1 ? 0 : R : 255) * 0x10000 +
        (G < 255 ? G < 1 ? 0 : G : 255) * 0x100 +
        (B < 255 ? B < 1 ? 0 : B : 255)).toString(16).slice(1);
}

function applyGlobalThemeColorToPage(color) {
    var asEmbedded = !!document.getElementById('accountSettingsRoot');
    var asStyleId = asEmbedded ? 'as-global-theme-color-style' : 'global-theme-color-style';
    var style = document.createElement('style');
    style.id = asStyleId;
    var existingStyle = document.getElementById(asStyleId);
    if (existingStyle) {
        existingStyle.remove();
    }
    
    var lighterColor = adjustColorBrightness(color, 20);
    
    style.textContent = `
        :root {
            --global-theme-primary: ${color};
            --global-theme-secondary: ${lighterColor};
            --global-theme-gradient: linear-gradient(135deg, ${color} 0%, ${lighterColor} 100%);
        }
        .sidebar-avatar {
            background: var(--global-theme-gradient) !important;
        }
        .menu-item:hover {
            background: rgba(${hexToRgb(color)}, 0.1) !important;
            border-left-color: ${color} !important;
        }
        .menu-item.active {
            background: linear-gradient(135deg, rgba(${hexToRgb(color)}, 0.1) 0%, rgba(${hexToRgb(lighterColor)}, 0.1) 100%) !important;
            border-left-color: ${color} !important;
            color: ${color} !important;
        }
        .back-btn {
            background: var(--global-theme-gradient) !important;
        }
        .back-btn:hover {
            box-shadow: 0 5px 15px rgba(${hexToRgb(color)}, 0.4) !important;
        }
        .collapse-all-btn {
            background: rgba(${hexToRgb(color)}, 0.1) !important;
            color: ${color} !important;
        }
        .collapse-all-btn:hover {
            background: rgba(${hexToRgb(color)}, 0.2) !important;
        }
        .header-left::before {
            background: var(--global-theme-gradient) !important;
        }
        .card-icon {
            background: var(--global-theme-gradient) !important;
        }
        .card-collapse-btn {
            background: rgba(${hexToRgb(color)}, 0.1) !important;
            color: ${color} !important;
        }
        .card-collapse-btn:hover {
            background: rgba(${hexToRgb(color)}, 0.2) !important;
        }
        .two-factor-item {
            background: rgba(${hexToRgb(color)}, 0.05) !important;
            border-color: rgba(${hexToRgb(color)}, 0.1) !important;
        }
        .two-factor-item:hover {
            background: rgba(${hexToRgb(color)}, 0.1) !important;
            border-color: rgba(${hexToRgb(color)}, 0.2) !important;
        }
        .two-factor-btn {
            background: var(--global-theme-gradient) !important;
        }
        .two-factor-btn:hover {
            box-shadow: 0 5px 15px rgba(${hexToRgb(color)}, 0.4) !important;
        }
        .form-input-group input {
            border-color: rgba(${hexToRgb(color)}, 0.3) !important;
        }
        .form-input-group input:focus {
            border-color: ${color} !important;
            box-shadow: 0 0 0 2px rgba(${hexToRgb(color)}, 0.2) !important;
        }
        textarea {
            border-color: rgba(${hexToRgb(color)}, 0.3) !important;
        }
        textarea:focus {
            border-color: ${color} !important;
            box-shadow: 0 0 0 2px rgba(${hexToRgb(color)}, 0.2) !important;
        }
        .toggle-switch input:checked + .toggle-slider {
            background-color: ${color} !important;
        }
        body.dark-mode .toggle-switch input:checked + .toggle-slider {
            background: var(--global-theme-gradient) !important;
        }
        .stat-card {
            background: linear-gradient(135deg, rgba(${hexToRgb(color)}, 0.1) 0%, rgba(${hexToRgb(lighterColor)}, 0.1) 100%) !important;
        }
        .stat-card:hover {
            box-shadow: 0 10px 25px rgba(${hexToRgb(color)}, 0.2) !important;
        }
        .stat-icon {
            background: var(--global-theme-gradient) !important;
        }
        .avatar-option {
            background: var(--global-theme-gradient) !important;
        }
        .avatar-option:hover {
            box-shadow: 0 5px 15px rgba(${hexToRgb(color)}, 0.3) !important;
        }
        .avatar-option.selected {
            border-color: ${color} !important;
            box-shadow: 0 0 0 4px rgba(${hexToRgb(color)}, 0.3) !important;
        }
        .upload-avatar-btn {
            background: var(--global-theme-gradient) !important;
        }
        .upload-avatar-btn:hover {
            box-shadow: 0 5px 15px rgba(${hexToRgb(color)}, 0.4) !important;
        }
        .selecting-indicator {
            background: var(--global-theme-gradient) !important;
        }
        .selecting-indicator::after {
            border-top-color: ${lighterColor} !important;
        }
        .preview-button {
            background: var(--global-theme-gradient) !important;
        }
        .submit-btn {
            background: var(--global-theme-gradient) !important;
        }
        .submit-btn:hover {
            box-shadow: 0 5px 15px rgba(${hexToRgb(color)}, 0.4) !important;
        }
        .edit-btn, .copy-btn, .action-btn {
            background: var(--global-theme-gradient) !important;
        }
        .edit-btn:hover, .copy-btn:hover, .action-btn:hover {
            box-shadow: 0 3px 10px rgba(${hexToRgb(color)}, 0.3) !important;
        }
        .confirm-btn {
            background: var(--global-theme-gradient) !important;
        }
        .confirm-btn:hover {
            box-shadow: 0 4px 12px rgba(${hexToRgb(color)}, 0.3) !important;
        }
        .progress-fill {
            background: linear-gradient(90deg, ${color} 0%, ${lighterColor} 100%) !important;
        }
        .game-progress-fill {
            background: linear-gradient(90deg, ${color} 0%, ${lighterColor} 100%) !important;
        }
        .achievement-item.unlocked .achievement-icon {
            background: var(--global-theme-gradient) !important;
        }
        .achievement-game-tag {
            background: rgba(${hexToRgb(color)}, 0.1) !important;
            color: ${color} !important;
        }
        .game-selector-btn {
            border-color: ${color} !important;
            background: linear-gradient(135deg, rgba(${hexToRgb(color)}, 0.1) 0%, rgba(${hexToRgb(lighterColor)}, 0.1) 100%) !important;
            color: ${color} !important;
        }
        .game-selector-btn:hover {
            border-color: ${color} !important;
            box-shadow: 0 4px 12px rgba(${hexToRgb(color)}, 0.3) !important;
        }
        .game-selector-btn.active {
            border-color: ${color} !important;
            background: linear-gradient(135deg, rgba(${hexToRgb(color)}, 0.15) 0%, rgba(${hexToRgb(lighterColor)}, 0.15) 100%) !important;
            color: ${color} !important;
        }
        .game-progress-percent {
            color: ${color} !important;
        }
    `;
    
    // 内嵌模式：将选择器作用域限定到 #accountSettingsRoot，同时同步启动器全局主题色
    if (asEmbedded) {
        style.textContent = style.textContent.replace(/(^|\})\s*([^{}@]+)\{/g, function(m, brace, selText) {
            var sels = selText.split(',').map(function(s) {
                s = s.trim();
                if (!s) return '';
                if (s === ':root') return s;
                if (/^body\.dark-mode\b/.test(s)) {
                    return s.replace(/^body\.dark-mode\s+/, 'body.dark-mode #accountSettingsRoot ');
                }
                return '#accountSettingsRoot ' + s;
            }).filter(Boolean).join(', ');
            return brace + '\n' + sels + ' {';
        });
        if (typeof window.applyGlobalThemeColorToLoginPage === 'function') {
            try { window.applyGlobalThemeColorToLoginPage(color); } catch (e) {}
        }
    }
    
    document.head.appendChild(style);
}

function hexToRgb(hex) {
    var result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? parseInt(result[1], 16) + ', ' + parseInt(result[2], 16) + ', ' + parseInt(result[3], 16) : '212, 93, 121';
}

function toggleEnhancedFeatures() {
    var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
    var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
    var user = users.find(function(u) {
        return u.username === currentUser.username;
    });
    
    if (!user) return;
    
    var currentEnabled = user.userProfile && user.userProfile.enhancedFeaturesEnabled !== undefined ? user.userProfile.enhancedFeaturesEnabled : true;
    
    if (currentEnabled) {
        showDisableEnhancedFeaturesConfirm();
    } else {
        doToggleEnhancedFeatures();
    }
}

function doToggleEnhancedFeatures() {
    var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
    var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
    var user = users.find(function(u) {
        return u.username === currentUser.username;
    });
    
    if (!user) return;
    
    var isEnabled = !(user.userProfile && user.userProfile.enhancedFeaturesEnabled !== undefined ? user.userProfile.enhancedFeaturesEnabled : true);
    
    if (!user.userProfile) {
        user.userProfile = {};
    }
    user.userProfile.enhancedFeaturesEnabled = isEnabled;
    
    localStorage.setItem('registeredUsers', JSON.stringify(users));
    
    updateEnhancedFeaturesToggleState();
    
    if (typeof parent.updateEnhancedFeatureButtons === 'function') {
        parent.updateEnhancedFeatureButtons();
    }
}

function showDisableEnhancedFeaturesConfirm() {
    var modal = document.getElementById('disableEnhancedFeaturesConfirmModal');
    if (modal) {
        modal.style.display = 'flex';
        setTimeout(function() {
            modal.classList.add('show');
        }, 10);
    }
}

function hideDisableEnhancedFeaturesConfirm() {
    var modal = document.getElementById('disableEnhancedFeaturesConfirmModal');
    if (modal) {
        modal.classList.remove('show');
        setTimeout(function() {
            modal.style.display = 'none';
        }, 300);
    }
}

function updateEnhancedFeaturesToggleState() {
    var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
    var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
    var user = users.find(function(u) {
        return u.username === currentUser.username;
    });
    
    var isEnabled = user && user.userProfile && user.userProfile.enhancedFeaturesEnabled !== undefined ? user.userProfile.enhancedFeaturesEnabled : true;
    
    var toggleBtn = document.getElementById('enhancedFeaturesToggleBtn');
    if (toggleBtn) {
        if (isEnabled) {
            toggleBtn.classList.add('enabled');
            toggleBtn.innerHTML = '<i class="fas fa-power-off"></i><span>关闭增强功能</span>';
        } else {
            toggleBtn.classList.remove('enabled');
            toggleBtn.innerHTML = '<i class="fas fa-power-off"></i><span>启用增强功能</span>';
        }
    }
    
    var cardContent = document.querySelector('#section-enhanced-features .card-content');
    if (cardContent) {
        var toggles = cardContent.querySelectorAll('.toggle-switch input[type="checkbox"]');
        toggles.forEach(function(toggle) {
            toggle.disabled = !isEnabled;
            var slider = toggle.nextElementSibling;
            if (slider) {
                if (!isEnabled) {
                    slider.classList.add('disabled');
                } else {
                    slider.classList.remove('disabled');
                }
            }
        });
    }

    // ==================== 账户资料统一修改（关于启动器 ↔ 系统设置互通） ====================
    // 用户名 / 个性签名 / 邮箱地址 / 手机号码的唯一修改入口。
    // 邮箱与手机号需先验证账户密码，再输入验证码，全部通过后才允许写入新值；
    // 所有改动统一写回 registeredUsers 与 currentUser，两个页面读取同一份本地数据，天然保持同步。
    (function initPreAccountForm() {
        function esc(str) {
            return String(str == null ? '' : str).replace(/[&<>"']/g, function (c) {
                return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
            });
        }
        function getUsers() {
            try { return JSON.parse(localStorage.getItem('registeredUsers') || '[]') || []; } catch (e) { return []; }
        }
        function saveUsers(users) {
            try { localStorage.setItem('registeredUsers', JSON.stringify(users)); } catch (e) {}
        }
        function getCurrentUsername() {
            try { return (JSON.parse(localStorage.getItem('currentUser') || '{}') || {}).username || ''; } catch (e) { return ''; }
        }
        function findUserIndex(users, username) {
            for (var i = 0; i < users.length; i++) {
                if (users[i] && users[i].username === username) return i;
            }
            return -1;
        }
        function formatRegTime(value) {
            if (!value) return '';
            var d = new Date(value);
            if (isNaN(d.getTime())) return '';
            var m = String(d.getMonth() + 1).padStart(2, '0');
            var day = String(d.getDate()).padStart(2, '0');
            return d.getFullYear() + '/' + m + '/' + day;
        }
        function getSnapshot() {
            var users = getUsers();
            var idx = findUserIndex(users, getCurrentUsername());
            if (idx === -1) return null;
            var user = users[idx];
            return {
                username: user.username || '',
                userId: user.userId || '',
                regTime: formatRegTime(user.createdAt),
                email: user.email || '',
                phone: user.phone || '',
                bio: (user.userProfile && user.userProfile.bio) || ''
            };
        }
        function notifyChange(field, value) {
            try {
                window.dispatchEvent(new CustomEvent('pre-account-updated', { detail: { field: field, value: value } }));
            } catch (e) {}
        }
        function toast(msg) {
            if (typeof showAlert === 'function') {
                try { showAlert(msg); return; } catch (e) {}
            }
            if (window.console && console.log) console.log('[账户] ' + msg);
        }

        /* 统一风格弹窗（图标方块 + 居中标题 + 描述 + 输入框 + 灰/粉双按钮） */
        function openModal(opts) {
            opts = opts || {};
            var mask = document.createElement('div');
            mask.className = 'pre-modal-mask';

            var fieldsHtml = '';
            (opts.fields || []).forEach(function (f) {
                var value = esc(f.value || '');
                var attrs = ' class="pre-modal-input" data-key="' + esc(f.key) + '"'
                    + ' placeholder="' + esc(f.placeholder || '') + '"'
                    + (f.maxlength ? ' maxlength="' + f.maxlength + '"' : '');
                var input;
                if (f.type === 'textarea') {
                    input = '<textarea' + attrs + '>' + value + '</textarea>';
                } else {
                    input = '<input type="' + esc(f.type || 'text') + '"' + attrs + ' value="' + value + '">';
                }
                fieldsHtml += '<label class="pre-modal-field"><span class="pre-modal-label">' + esc(f.label || '') + '</span>' + input + '</label>';
            });

            mask.innerHTML = ''
                + '<div class="pre-modal-box" role="dialog" aria-modal="true">'
                +   '<div class="pre-modal-icon"><i class="' + esc(opts.icon || 'fas fa-pen') + '"></i></div>'
                +   '<div class="pre-modal-title">' + esc(opts.title || '') + '</div>'
                +   (opts.desc ? '<div class="pre-modal-text">' + opts.desc + '</div>' : '')
                +   (fieldsHtml ? '<div class="pre-modal-fields">' + fieldsHtml + '</div>' : '')
                +   '<div class="pre-modal-error"></div>'
                +   '<div class="pre-modal-actions">'
                +     '<button type="button" class="pre-modal-btn pre-modal-cancel">' + esc(opts.cancelText || '取消') + '</button>'
                +     '<button type="button" class="pre-modal-btn pre-modal-ok">' + esc(opts.okText || '确定') + '</button>'
                +   '</div>'
                + '</div>';
            document.body.appendChild(mask);

            var errorEl = mask.querySelector('.pre-modal-error');
            var closed = false;

            function onKey(e) {
                if (e.key === 'Escape') {
                    e.stopPropagation();
                    close();
                } else if (e.key === 'Enter' && opts.submitOnEnter !== false) {
                    var tag = (e.target && e.target.tagName) || '';
                    if (tag === 'TEXTAREA') return;
                    submit();
                }
            }
            function close() {
                if (closed) return;
                closed = true;
                document.removeEventListener('keydown', onKey, true);
                mask.classList.remove('pre-modal-show');
                setTimeout(function () {
                    if (mask.parentNode) mask.parentNode.removeChild(mask);
                }, 220);
            }
            function submit() {
                var values = {};
                var inputs = mask.querySelectorAll('[data-key]');
                for (var i = 0; i < inputs.length; i++) {
                    values[inputs[i].getAttribute('data-key')] = inputs[i].value;
                }
                setError('');
                if (typeof opts.onOk === 'function') opts.onOk(values, api);
            }
            function setError(msg) {
                errorEl.textContent = msg || '';
                errorEl.style.display = msg ? 'block' : 'none';
            }

            var api = { close: close, setError: setError, submit: submit };

            mask.querySelector('.pre-modal-cancel').addEventListener('click', function () {
                close();
                if (typeof opts.onCancel === 'function') opts.onCancel();
            });
            mask.querySelector('.pre-modal-ok').addEventListener('click', submit);
            mask.addEventListener('click', function (e) {
                if (e.target === mask) close();
            });
            document.addEventListener('keydown', onKey, true);

            mask.style.display = 'flex';
            requestAnimationFrame(function () { mask.classList.add('pre-modal-show'); });
            setTimeout(function () {
                var first = mask.querySelector('[data-key]');
                if (first) first.focus();
            }, 80);
            return api;
        }

        /* 第一步：验证账户密码 */
        function verifyPassword(purpose, next) {
            openModal({
                icon: 'fas fa-shield-halved',
                title: '验证账户密码',
                desc: '为保障账户安全，' + esc(purpose) + '前需先验证当前账户的登录密码。',
                fields: [{ key: 'password', label: '账户密码', type: 'password', placeholder: '请输入当前登录密码' }],
                okText: '下一步',
                onOk: function (values, api) {
                    var users = getUsers();
                    var idx = findUserIndex(users, getCurrentUsername());
                    if (idx === -1) { api.setError('未找到当前账户信息'); return; }
                    var inputPwd = String(values.password || '');
                    if (!inputPwd) { api.setError('请输入账户密码'); return; }
                    if (inputPwd !== users[idx].password) { api.setError('密码错误，请重新输入'); return; }
                    api.close();
                    next();
                }
            });
        }

        /* 第二步：验证验证码 */
        function verifyCode(purpose, next) {
            var code = String(Math.floor(100000 + Math.random() * 900000));
            openModal({
                icon: 'fas fa-envelope-open-text',
                title: '验证验证码',
                desc: '验证码已发送至当前设备：<span class="pre-modal-code">' + code + '</span><br>请输入该验证码完成' + esc(purpose) + '验证。',
                fields: [{ key: 'code', label: '验证码', type: 'text', placeholder: '请输入 6 位验证码', maxlength: 6 }],
                okText: '验证',
                onOk: function (values, api) {
                    var inputCode = String(values.code || '').trim();
                    if (!inputCode) { api.setError('请输入验证码'); return; }
                    if (inputCode !== code) { api.setError('验证码错误，请重新输入'); return; }
                    api.close();
                    next();
                }
            });
        }

        /* 修改用户名 */
        function changeUsername(onDone) {
            var snap = getSnapshot();
            if (!snap) { toast('未找到当前账户信息'); return; }
            openModal({
                icon: 'fas fa-user-pen',
                title: '修改用户名',
                desc: '用户名长度为 3 - 20 个字符，修改后将同步到系统设置与大厅显示。',
                fields: [{ key: 'username', label: '新用户名', value: snap.username, placeholder: '请输入新的用户名', maxlength: 20 }],
                okText: '保存',
                onOk: function (values, api) {
                    var name = String(values.username || '').trim();
                    if (name.length < 3) { api.setError('用户名至少 3 个字符'); return; }
                    if (name.length > 20) { api.setError('用户名不能超过 20 个字符'); return; }
                    var users = getUsers();
                    var idx = findUserIndex(users, snap.username);
                    if (idx === -1) { api.setError('未找到当前账户信息'); return; }
                    for (var i = 0; i < users.length; i++) {
                        if (i !== idx && users[i] && users[i].username === name) {
                            api.setError('该用户名已被占用');
                            return;
                        }
                    }
                    if (name !== snap.username) {
                        users[idx].username = name;
                        saveUsers(users);
                        try {
                            var cu = JSON.parse(localStorage.getItem('currentUser') || '{}') || {};
                            cu.username = name;
                            localStorage.setItem('currentUser', JSON.stringify(cu));
                        } catch (e) {}
                    }
                    api.close();
                    notifyChange('username', name);
                    toast('用户名已更新');
                    if (typeof onDone === 'function') onDone(name);
                }
            });
        }

        /* 修改个性签名 */
        function changeBio(onDone) {
            var snap = getSnapshot();
            if (!snap) { toast('未找到当前账户信息'); return; }
            openModal({
                icon: 'fas fa-signature',
                title: '修改个性签名',
                desc: '个性签名最多 100 个字符，保存后同步到系统设置页。',
                fields: [{ key: 'bio', label: '个性签名', type: 'textarea', value: snap.bio, placeholder: '写点什么...', maxlength: 100 }],
                okText: '保存',
                submitOnEnter: false,
                onOk: function (values, api) {
                    var bio = String(values.bio || '').trim();
                    if (bio.length > 100) { api.setError('个性签名不能超过 100 个字符'); return; }
                    var users = getUsers();
                    var idx = findUserIndex(users, snap.username);
                    if (idx === -1) { api.setError('未找到当前账户信息'); return; }
                    if (!users[idx].userProfile) users[idx].userProfile = {};
                    users[idx].userProfile.bio = bio;
                    saveUsers(users);
                    api.close();
                    notifyChange('bio', bio);
                    toast('个性签名已更新');
                    if (typeof onDone === 'function') onDone(bio);
                }
            });
        }

        /* 修改 / 绑定邮箱、手机号：密码 → 验证码 → 设置新值 */
        function changeContact(type, onDone) {
            var isEmail = type === 'email';
            var label = isEmail ? '邮箱地址' : '手机号码';
            var snap = getSnapshot();
            if (!snap) { toast('未找到当前账户信息'); return; }

            verifyPassword(label, function () {
                verifyCode(label, function () {
                    openModal({
                        icon: isEmail ? 'fas fa-envelope' : 'fas fa-mobile-screen-button',
                        title: (snap[type] ? '修改' : '绑定') + label,
                        desc: '身份验证已通过，请输入新的' + esc(label) + '。',
                        fields: [{
                            key: 'value',
                            label: '新' + label,
                            type: isEmail ? 'email' : 'tel',
                            value: snap[type] || '',
                            placeholder: '请输入' + label
                        }],
                        okText: '保存',
                        onOk: function (values, api) {
                            var val = String(values.value || '').trim();
                            if (!val) { api.setError('请输入' + label); return; }
                            if (isEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val)) { api.setError('邮箱格式不正确'); return; }
                            if (!isEmail && !/^1[3-9]\d{9}$/.test(val)) { api.setError('请输入正确的 11 位手机号码'); return; }
                            var users = getUsers();
                            var idx = findUserIndex(users, snap.username);
                            if (idx === -1) { api.setError('未找到当前账户信息'); return; }
                            users[idx][type] = val;
                            saveUsers(users);
                            try {
                                var cu = JSON.parse(localStorage.getItem('currentUser') || '{}') || {};
                                cu[type] = val;
                                localStorage.setItem('currentUser', JSON.stringify(cu));
                            } catch (e) {}
                            api.close();
                            notifyChange(type, val);
                            toast(label + '已更新');
                            if (typeof onDone === 'function') onDone(val);
                        }
                    });
                });
            });
        }

        window.PreAccountForm = {
            getSnapshot: getSnapshot,
            changeUsername: changeUsername,
            changeBio: changeBio,
            changeContact: changeContact
        };
    })();
}
