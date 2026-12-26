// ==UserScript==
// @name         有谱么智能打印助手（预览）
// @namespace    http://tampermonkey.net/
// @version      4.9.0
// @description  打印当前页面已显示的和弦谱和 SVG 六线谱，支持自定义页边距和分页
// @author       Gavi
// @match        https://yopu.co/*
// @icon         https://cdn.yopu.co/img/logo.bd260b19.svg
// @grant        none
// ==/UserScript==

(function() {
    'use strict';
    // 初始默认设置
    const DEFAULT_SETTINGS = {
        leftMargin: 5,
        rightMargin: 5,
        topMargin: 10,
        bottomMargin: 10,
        lineSpacing: 0
    };
    const PRINT_SETTINGS_KEY = 'youshengpu_print_settings';
    let getSavedPrintSettings, savePrintSettings, isSettingsModified, createPrintDialog;
    let createPrintButton, handlePrint, pageBySVGElements, createNewPage;
    let shouldInvertByFirstSVGText, normalizeColor, getColorLuminance;

    // 打印设置相关函数
    getSavedPrintSettings = function() {
        try {
            const saved = localStorage.getItem(PRINT_SETTINGS_KEY);
            return saved ? JSON.parse(saved) : { ...DEFAULT_SETTINGS };
        } catch (error) {
            console.error('获取保存的设置失败，使用默认设置:', error);
            return { ...DEFAULT_SETTINGS };
        }
    };

    savePrintSettings = function(settings) {
        try {
            localStorage.setItem(PRINT_SETTINGS_KEY, JSON.stringify(settings));
        } catch (error) {
            console.error('保存设置失败:', error);
        }
    };

    isSettingsModified = function(currentSettings) {
        return Object.keys(DEFAULT_SETTINGS).some(key =>
            currentSettings[key] !== DEFAULT_SETTINGS[key]
        );
    };

    createPrintDialog = function(inputCallback) {
        const overlay = document.createElement('div');
        overlay.id = 'print-settings-overlay';
        overlay.style.cssText = `
            position: fixed !important;
            top: 0 !important;
            left: 0 !important;
            width: 100% !important;
            height: 100% !important;
            background: rgba(0, 0, 0, 0.5) !important;
            z-index: 99998 !important;
            display: block !important;
            overflow: hidden !important;
            pointer-events: auto !important;
        `;

        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) {
                document.body.removeChild(overlay);
            }
        });

        const dialog = document.createElement('div');
        dialog.id = 'print-settings-dialog';
        dialog.style.cssText = `
            background: rgba(255, 255, 255, 0.1) !important;
            backdrop-filter: blur(16px) !important;
            padding: 24px !important;
            border-radius: 16px !important;
            box-shadow: 0 8px 32px rgba(0, 0, 0, 0.25) !important;
            width: 360px !important;
            max-width: 90% !important;
            z-index: 99999 !important;
            border: 1px solid rgba(255, 255, 255, 0.18) !important;
            color: white !important;
            position: absolute !important;
            top: 50% !important;
            left: 50% !important;
            transform: translate(-50%, -50%) !important;
            margin: 0 !important;
            pointer-events: auto !important;
        `;

        const title = document.createElement('h3');
        title.textContent = '打印设置';
        title.style.cssText = `
            margin-top: 0;
            text-align: center;
            font-size: 20px;
            color: #fff;
            text-shadow:
                -1px -1px 1px rgba(0, 0, 0, 0.3),
                1px -1px 1px rgba(0, 0, 0, 0.3),
                -1px 1px 1px rgba(0, 0, 0, 0.3),
                1px 1px 1px rgba(0, 0, 0, 0.3);
        `;
        dialog.appendChild(title);

        const form = document.createElement('form');
        form.id = 'print-settings-form';

        const inputs = {};

        function createInputField(labelText, id, defaultValue, unit = '') {
            const container = document.createElement('div');
            container.style.cssText = 'margin-bottom: 18px;';

            const label = document.createElement('label');
            label.textContent = labelText;
            label.style.cssText = `
                display: block;
                margin-bottom: 6px;
                font-weight: 500;
                color: #e0e0e0;
                text-shadow:
                    -0.5px -0.5px 0.5px rgba(0, 0, 0, 0.2),
                    0.5px -0.5px 0.5px rgba(0, 0, 0, 0.2),
                    -0.5px 0.5px 0.5px rgba(0, 0, 0, 0.2),
                    0.5px 0.5px 0.5px rgba(0, 0, 0, 0.2);
            `;
            label.setAttribute('for', id);

            const input = document.createElement('input');
            input.type = 'number';
            input.id = id;
            input.value = defaultValue;
            input.style.cssText = `
                width: 100%;
                padding: 10px 12px;
                border: 1px solid rgba(255, 255, 255, 0.15);
                border-radius: 8px;
                box-sizing: border-box;
                background: rgba(255, 255, 255, 0.05);
                backdrop-filter: blur(4px);
                font-size: 14px;
                color: #fff;
                transition: border-color 0.3s, box-shadow 0.3s;
            `;

            input.addEventListener('focus', () => {
                input.style.borderColor = '#8e24aa';
                input.style.boxShadow = '0 0 0 3px rgba(142, 36, 170, 0.2)';
            });

            input.addEventListener('blur', () => {
                input.style.borderColor = 'rgba(255, 255, 255, 0.15)';
                input.style.boxShadow = 'none';
                checkSettingsChange();
            });

            const unitSpan = document.createElement('span');
            unitSpan.textContent = unit;
            unitSpan.style.cssText = `
                margin-left: 5px;
                color: #aaa;
            `;

            container.appendChild(label);
            container.appendChild(input);
            if (unit) container.appendChild(unitSpan);

            inputs[id] = input;
            return container;
        }

        const savedSettings = getSavedPrintSettings();

        form.appendChild(createInputField('左边距', 'left-margin', savedSettings.leftMargin, 'mm'));
        form.appendChild(createInputField('右边距', 'right-margin', savedSettings.rightMargin, 'mm'));
        form.appendChild(createInputField('上边距', 'top-margin', savedSettings.topMargin, 'mm'));
        form.appendChild(createInputField('下边距', 'bottom-margin', savedSettings.bottomMargin, 'mm'));
        form.appendChild(createInputField('行间距', 'line-spacing', savedSettings.lineSpacing, 'mm'));

        const resetText = document.createElement('div');
        resetText.textContent = '重置数据';
        resetText.style.cssText = `
            color: #ff9800;
            text-align: center;
            cursor: pointer;
            font-size: 13px;
            margin: -10px 0 5px 0;
            transition: color 0.2s;
            display: none;
        `;

        resetText.addEventListener('mouseenter', () => {
            resetText.style.color = '#ffb74d';
        });

        resetText.addEventListener('mouseleave', () => {
            resetText.style.color = '#ff9800';
        });

        resetText.addEventListener('click', () => {
            inputs['left-margin'].value = DEFAULT_SETTINGS.leftMargin;
            inputs['right-margin'].value = DEFAULT_SETTINGS.rightMargin;
            inputs['top-margin'].value = DEFAULT_SETTINGS.topMargin;
            inputs['bottom-margin'].value = DEFAULT_SETTINGS.bottomMargin;
            inputs['line-spacing'].value = DEFAULT_SETTINGS.lineSpacing;
            savePrintSettings(DEFAULT_SETTINGS);
            checkSettingsChange();
        });

        function checkSettingsChange() {
            const currentSettings = {
                leftMargin: parseFloat(inputs['left-margin'].value) || 0,
                rightMargin: parseFloat(inputs['right-margin'].value) || 0,
                topMargin: parseFloat(inputs['top-margin'].value) || 0,
                bottomMargin: parseFloat(inputs['bottom-margin'].value) || 0,
                lineSpacing: parseFloat(inputs['line-spacing'].value) || 0
            };
            if (isSettingsModified(currentSettings)) {
                resetText.style.display = 'block';
            } else {
                resetText.style.display = 'none';
            }
        }

        form.appendChild(resetText);

        const buttonContainer = document.createElement('div');
        buttonContainer.style.cssText = `
            display: flex !important;
            gap: 12px !important;
            margin-top: 10px !important;
            width: 100% !important;
            box-sizing: border-box !important;
            padding: 0 !important;
            border: none !important;
            background: transparent !important;
            flex-wrap: nowrap !important;
            align-items: center !important;
            justify-content: space-between !important;
        `;

        const submitBtn = document.createElement('button');
        submitBtn.type = 'button';
        submitBtn.textContent = '确认打印';
        submitBtn.style.cssText = `
            flex: 1 !important;
            padding: 10px 16px !important;
            background: rgba(76, 175, 80, 0.9) !important;
            color: white !important;
            border: none !important;
            border-radius: 8px !important;
            cursor: pointer !important;
            font-size: 14px !important;
            font-weight: 500 !important;
            text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.2) !important;
            transition: background 0.3s, transform 0.2s !important;
            backdrop-filter: blur(4px) !important;
            box-sizing: border-box !important;
            min-width: 0 !important;
        `;

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.textContent = '取消';
        cancelBtn.style.cssText = `
            flex: 1 !important;
            padding: 10px 16px !important;
            background: rgba(244, 67, 54, 0.9) !important;
            color: white !important;
            border: none !important;
            border-radius: 8px !important;
            cursor: pointer !important;
            font-size: 14px !important;
            font-weight: 500 !important;
            text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.2) !important;
            transition: background 0.3s, transform 0.2s !important;
            backdrop-filter: blur(4px) !important;
            box-sizing: border-box !important;
            min-width: 0 !important;
        `;

        submitBtn.addEventListener('mouseenter', () => {
            submitBtn.style.background = 'rgba(76, 175, 80, 1)';
            submitBtn.style.transform = 'translateY(-1px)';
        });

        submitBtn.addEventListener('mouseleave', () => {
            submitBtn.style.background = 'rgba(76, 175, 80, 0.9)';
            submitBtn.style.transform = 'translateY(0)';
        });

        cancelBtn.addEventListener('mouseenter', () => {
            cancelBtn.style.background = 'rgba(244, 67, 54, 1)';
            cancelBtn.style.transform = 'translateY(-1px)';
        });

        cancelBtn.addEventListener('mouseleave', () => {
            cancelBtn.style.background = 'rgba(244, 67, 54, 0.9)';
            cancelBtn.style.transform = 'translateY(0)';
        });

        buttonContainer.appendChild(submitBtn);
        buttonContainer.appendChild(cancelBtn);
        const inspect = document.createElement('button');
        inspect.type = 'button';
        inspect.textContent = '查看页面结构';
        inspect.style.cssText = 'cursor:pointer;color:#267548;background:white;border:0;padding:6px';
        const report = document.createElement('textarea');
        report.readOnly = true;
        report.hidden = true;
        report.rows = 4;
        report.style.width = '100%';
        inspect.onclick = () => {
            report.value = describeLayout();
            report.hidden = false;
            report.focus();
            report.select();
        };
        form.append(buttonContainer, inspect, report);

        dialog.appendChild(form);
        overlay.appendChild(dialog);
        document.body.appendChild(overlay);

        checkSettingsChange();

        submitBtn.addEventListener('click', () => {
            const settings = {
                leftMargin: parseFloat(inputs['left-margin'].value) || 5,
                rightMargin: parseFloat(inputs['right-margin'].value) || 5,
                topMargin: parseFloat(inputs['top-margin'].value) || 3,
                bottomMargin: parseFloat(inputs['bottom-margin'].value) || 3,
                lineSpacing: parseFloat(inputs['line-spacing'].value) || 0
            };
            savePrintSettings(settings);
            inputCallback(settings);
            document.body.removeChild(overlay);
        });

        cancelBtn.addEventListener('click', () => {
            document.body.removeChild(overlay);
        });
    };

    // 创建打印按钮
    createPrintButton = function() {
        const btn = document.createElement('button');
        btn.textContent = '🎼智能打印';
        btn.style.cssText = `
            padding: 8px 12px;
            background: rgba(76, 175, 80, 0.9);
            color: white;
            border: none;
            border-radius: 6px;
            cursor: pointer;
            font-size: 14px;
            font-weight: 500;
            text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.2);
            transition: background 0.3s, transform 0.2s;
            margin-top: 8px;
            width: 100%;
        `;

        btn.addEventListener('mouseenter', () => {
            btn.style.background = 'rgba(76, 175, 80, 1)';
            btn.style.transform = 'translateY(-1px)';
        });

        btn.addEventListener('mouseleave', () => {
            btn.style.background = 'rgba(76, 175, 80, 0.9)';
            btn.style.transform = 'translateY(0)';
        });

        btn.addEventListener('click', handlePrint);
        return btn;
    };

    // 和弦谱由行内文字、绝对定位的和弦及独立图表组成，保留原有层级。
    function printChordSheet(sheet, settings) {
        const {topMargin, rightMargin, bottomMargin, leftMargin, lineSpacing} = settings;
        const root = document.createElement('div');
        root.id = 'ysp-chord-print';
        root.style.display = 'none';
        const heading = document.createElement('h2');
        heading.textContent = document.title;
        const copy = sheet.cloneNode(true);
        const source = [sheet, ...sheet.querySelectorAll('*')];
        const clones = [copy, ...copy.querySelectorAll('*')];
        const layout = ['display', 'position', 'font-family', 'font-size', 'font-weight',
            'line-height', 'letter-spacing', 'white-space', 'vertical-align', 'transform',
            'margin-top', 'margin-bottom', 'padding-top', 'padding-bottom'];
        source.forEach((el, i) => {
            if (el instanceof SVGElement) return;
            const css = getComputedStyle(el);
            const target = clones[i];
            if (css.display === 'none' || css.visibility === 'hidden' || el.matches('.no-print,button,script')) {
                target.remove();
                return;
            }
            for (const key of layout) target.style.setProperty(key, css.getPropertyValue(key));
            if (css.position === 'absolute') {
                target.style.top = css.top;
                target.style.left = css.left;
            }
        });
        root.append(heading, copy);
        const style = document.createElement('style');
        style.media = 'print';
        style.textContent = `
            @page { size: A4; margin: ${topMargin}mm ${rightMargin}mm ${bottomMargin}mm ${leftMargin}mm; }
            html, body { display:block!important; height:auto!important; overflow:visible!important;
                margin:0!important; padding:0!important; background:white!important; }
            body > :not(#ysp-chord-print) { display:none!important; }
            #ysp-chord-print, #ysp-chord-print .xhe-sheet, #ysp-chord-print .xhe-body {
                display:block!important; width:100%!important; height:auto!important;
                margin:0!important; padding:0!important; overflow:visible!important;
                max-width:none!important; min-width:0!important; position:static!important;
            }
            #ysp-chord-print * { color:black!important; background-color:transparent!important; }
            #ysp-chord-print :is(xhe-tab,xhe-rhythm,xhe-chord-anchor,hexi-tab,svg) {
                break-inside:avoid; max-width:100%;
            }
            #ysp-chord-print :is(h2,xhe-headline) { break-after:avoid; }
            #ysp-chord-print xhe-line-break { display:block!important; padding-bottom:${lineSpacing}mm!important; }
            #ysp-chord-print xhe-chord-anchor { padding-top:1.5em!important; }
            #ysp-chord-print xhe-chord-anchor > .chord { top:0!important; bottom:auto!important; }
        `;
        document.head.append(style);
        document.body.append(root);
        function cleanup() {
            root.remove();
            style.remove();
            window.removeEventListener('afterprint', cleanup);
        }
        window.addEventListener('afterprint', cleanup);
        setTimeout(() => {
            try {
                window.print();
            } catch (error) {
                cleanup();
                showNotification('错误', '和弦谱打印失败', 'error');
            }
        }, 0);
    }

    // 处理打印逻辑
    handlePrint = function() {
        createPrintDialog((inputValues) => {
            const preview = document.querySelectorAll('.sheet-container .trailer-wall');
            if ([...preview].some(el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible')) {
                showNotification('当前为受限预览', '请在网站开放完整谱面后再打印', 'info');
                return;
            }
            const chord = [...document.querySelectorAll('.sheet-container .xhe-sheet .xhe-body')]
                .find(el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible'
                    && el.querySelector('xhe-chord-anchor, xhe-tab, xhe-text, xhe-rhythm'));
            if (isScorePage() && chord) {
                printChordSheet(chord.closest('.xhe-sheet'), inputValues);
                return;
            }
            const printArea = findSurface();
            if (!printArea || !isScorePage()) {
                console.error('未找到可见的谱面，请等待加载完成后重试');
                showNotification('错误', '未找到可见的谱面，请等待加载完成后重试', 'error');
                return;
            }
            const printContainer = document.createElement('div');
            printContainer.id = 'temp-print-container';
            printContainer.style.cssText = `
                position: absolute;
                top: 0;
                left: 0;
                width: 100%;
                height: auto;
                background: #fff;
                z-index: 99999;
                overflow: visible;
                margin: 0;
                padding: 0;
                display: none;
            `;
            const clonedArea = document.createElement('div');
            for (const svg of visibleRows(printArea)) {
                clonedArea.appendChild(svg.cloneNode(true));
            }

            const pagedContent = pageBySVGElements(
                clonedArea,
                inputValues.lineSpacing,
                inputValues.leftMargin,
                inputValues.rightMargin,
                inputValues.topMargin,
                inputValues.bottomMargin
            );

            if (shouldInvertByFirstSVGText()) {
                pagedContent.classList.add('needs-invert');
            }
            printContainer.appendChild(pagedContent);

            const watermark = document.createElement('div');
            watermark.id = 'print-watermark';
            watermark.style.cssText = `
                text-align: center;
                font-size: 12px;
                color: #888;
                margin-top: 10px;
                page-break-before: avoid;
            `;

            if (pagedContent.children.length > 0) {
                const lastPage = pagedContent.lastChild;
                if (lastPage && lastPage.querySelector('.safe-area')) {
                    lastPage.querySelector('.safe-area').appendChild(watermark);
                } else {
                    pagedContent.appendChild(watermark);
                }
            }

            const style = document.createElement('style');
            style.setAttribute('media', 'print');
            style.textContent = `
                body > *:not(#temp-print-container) {
                    display: none !important;
                }
                #temp-print-container {
                    position: absolute !important;
                    top: 0 !important;
                    left: 0 !important;
                    width: 100% !important;
                    background: #fff !important;
                    z-index: 99999;
                }
                .print-page {
                    width: 100%;
                    height: 297mm;
                    position: relative;
                    page-break-after: always;
                    box-sizing: border-box;
                    background: #fff !important;
                    overflow: visible !important;
                    display: flex;
                    flex-direction: column;
                    justify-content: flex-start;
                }
                .print-page:last-child {
                    page-break-after: avoid !important;
                }
                .print-header {
                    position: absolute;
                    top: 0;
                    left: 0;
                    right: 0;
                    width: 100%;
                    text-align: center;
                    font-size: 20px;
                    font-weight: bold;
                    color: #222 !important;
                    height: 12mm;
                    line-height: 12mm;
                    background: #fff !important;
                    z-index: 10;
                    page-break-before: avoid;
                    border: none !important;
                    box-shadow: none !important;
                    backdrop-filter: none !important;
                    font-family: 'Inter', 'PingFang SC', 'Helvetica Neue', Arial, sans-serif;
                    letter-spacing: 0.5px;
                    margin: 0 !important;
                    padding: 0 !important;
                }
                .safe-area {
                    width: calc(100% - (${inputValues.leftMargin}mm + ${inputValues.rightMargin}mm)) !important;
                    margin-left: ${inputValues.leftMargin}mm !important;
                    margin-right: ${inputValues.rightMargin}mm !important;
                    margin-top: ${inputValues.topMargin}mm !important;
                    margin-bottom: ${inputValues.bottomMargin}mm !important;
                    position: relative !important;
                    box-sizing: border-box;
                    background: #fff !important;
                    overflow: visible !important;
                    border-radius: 0 !important;
                    box-shadow: none !important;
                    backdrop-filter: none !important;
                }
                .measure {
                    width: 100% !important;
                    height: auto !important;
                    margin-bottom: ${inputValues.lineSpacing}mm !important;
                    position: relative !important;
                    background: transparent !important;
                }
                .measure, svg {
                    page-break-inside: avoid !important;
                    display: block !important;
                }
                .needs-invert .measure svg {
                    filter: invert(100%) hue-rotate(180deg) !important;
                }
                style {
                    display: none !important;
                }
                @page {
                    margin: 0;
                    size: A4;
                }
                body, html {
                    margin: 0 !important;
                    padding: 0 !important;
                    background: #fff !important;
                }
                .print-footer-custom {
                    position: absolute;
                    left: 0;
                    right: 0;
                    bottom: -50mm;
                    height: 12mm;
                    width: 100%;
                    z-index: 2147483647;
                    pointer-events: none;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 12px;
                    color: #888;
                    font-family: 'Inter', 'PingFang SC', 'Helvetica Neue', Arial, sans-serif;
                    background: transparent !important;
                    box-sizing: border-box;
                }
                .footer-center {
                    flex: 1;
                    text-align: center;
                    font-size: 12px;
                    color: #888;
                    font-family: inherit;
                    pointer-events: none;
                }
                .footer-right {
                    width: 80px;
                    text-align: right;
                    font-size: 12px;
                    color: #888;
                    font-family: inherit;
                    margin-right: 12mm;
                    pointer-events: none;
                }
            `;
            document.head.appendChild(style);
            document.body.appendChild(printContainer);

            printContainer.style.display = 'block';

            const progressIndicator = createProgressIndicator();
            document.body.appendChild(progressIndicator);

            const scrollPosition = {
                x: window.scrollX,
                y: window.scrollY
            };

            setTimeout(() => {
                try {
                    window.print();
                    showNotification('提示', '打印操作已启动', 'info');
                } catch (error) {
                    console.error('打印失败:', error);
                    showNotification('错误', '打印操作失败', 'error');
                } finally {
                    setTimeout(() => {
                        cleanup();
                    }, 3000);
                }
            }, 300);

            let cleaned = false;
                function cleanup() {
                    if (cleaned) return;
                    cleaned = true;
                window.removeEventListener('afterprint', printListener);
                if (printContainer.parentNode) {
                    document.body.removeChild(printContainer);
                }
                if (style.parentNode) {
                    document.head.removeChild(style);
                }
                if (progressIndicator.parentNode) {
                    document.body.removeChild(progressIndicator);
                }
                window.scrollTo(scrollPosition.x, scrollPosition.y);
            }

            const printListener = cleanup;

            window.addEventListener('afterprint', printListener);
        });
    };

    // 分页处理函数
    pageBySVGElements = function(container, lineSpacing, leftMargin, rightMargin, topMargin, bottomMargin) {
        const svgElements = Array.from(container.children);
        if (svgElements.length === 0) return container;

        const pageContainer = document.createElement('div');
        const HEADER_HEIGHT_MM = 12;
        const PAGE_HEIGHT_MM = 297 - HEADER_HEIGHT_MM - topMargin - bottomMargin;
        const PAGE_HEIGHT_PX = PAGE_HEIGHT_MM * 3.78; // 1mm ≈ 3.78px

        let tempPages = [];
        let tempPage = [];
        let tempHeight = 0;

        svgElements.forEach((svg, idx) => {
            const wrapper = document.createElement('div');
            wrapper.className = 'measure';
            wrapper.appendChild(svg.cloneNode(true));
            wrapper.style.marginBottom = `${lineSpacing}mm`;
            wrapper.style.display = 'block';
            wrapper.style.background = 'transparent';
            wrapper.style.visibility = 'hidden';
            wrapper.style.position = 'absolute';
            wrapper.style.left = '-9999px';
            document.body.appendChild(wrapper);
            const h = wrapper.getBoundingClientRect().height + lineSpacing * 3.78;
            document.body.removeChild(wrapper);

            if (tempHeight + h > PAGE_HEIGHT_PX && tempPage.length > 0) {
                tempPages.push(tempPage);
                tempPage = [];
                tempHeight = 0;
            }
            tempPage.push(svg);
            tempHeight += h;
        });
        if (tempPage.length > 0) tempPages.push(tempPage);

        let title = document.title || '乐谱';
        const totalPages = tempPages.length;

        tempPages.forEach((svgGroup, pageIndex) => {
            const page = createNewPage(pageIndex < tempPages.length - 1);

            // 页眉
            const header = document.createElement('div');
            header.className = 'print-header glass-header';
            header.textContent = title;
            header.style.height = `12mm`;
            header.style.lineHeight = `12mm`;
            page.appendChild(header);

            // 安全区
            const safeArea = document.createElement('div');
            safeArea.className = 'safe-area glass-area';
            safeArea.style.marginLeft = `${leftMargin}mm`;
            safeArea.style.marginRight = `${rightMargin}mm`;
            safeArea.style.marginTop = `${topMargin}mm`;
            safeArea.style.marginBottom = `${bottomMargin}mm`;
            safeArea.style.overflow = 'hidden';
            safeArea.style.display = 'flex';
            safeArea.style.flexDirection = 'column';

            svgGroup.forEach(svg => {
                const wrapper = document.createElement('div');
                wrapper.className = 'measure';
                wrapper.appendChild(svg.cloneNode(true));
                wrapper.style.marginBottom = `${lineSpacing}mm`;
                wrapper.style.display = 'block';
                safeArea.appendChild(wrapper);
            });
            page.appendChild(safeArea);

            // 页脚水印和页码
            const footer = document.createElement('div');
            footer.className = 'print-footer-custom';
            footer.innerHTML = `
                <div class="footer-center">🎵Code By Gavi</div>
                <div class="footer-right">${pageIndex + 1} / ${totalPages}</div>
            `;
            page.appendChild(footer);

            pageContainer.appendChild(page);
        });

        return pageContainer;
    };

    createNewPage = function(addPageBreak) {
        const page = document.createElement('div');
        page.className = 'print-page';
        page.style.cssText = `
            width: 100%;
            height: 297mm;
            position: relative;
            page-break-after: ${addPageBreak ? 'always' : 'auto'};
        `;
        return page;
    };

    // 颜色反色判断
    shouldInvertByFirstSVGText = function() {
        try {
            const firstText = findSurface()?.querySelector('svg text');
            if (!firstText) return false;

            const fillColor = firstText.getAttribute('fill') || getComputedStyle(firstText).fill;
            const normalizedColor = normalizeColor(fillColor);

            return normalizedColor === 'rgb(255,255,255)' || getColorLuminance(normalizedColor) > 0.7;
        } catch (error) {
            console.error('判断反色失败:', error);
            return false;
        }
    };

    normalizeColor = function(color) {
        if (!color || color === 'none') return null;
        if (color.startsWith('rgb')) {
            const rgb = color.match(/\d+/g).map(Number);
            return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
        }
        if (color.startsWith('#')) {
            const hex = color.substring(1);
            let r, g, b;
            if (hex.length === 3) {
                r = parseInt(hex[0] + hex[0], 16);
                g = parseInt(hex[1] + hex[1], 16);
                b = parseInt(hex[2] + hex[2], 16);
            } else {
                r = parseInt(hex.substring(0, 2), 16);
                g = parseInt(hex.substring(2, 4), 16);
                b = parseInt(hex.substring(4, 6), 16);
            }
            return `rgb(${r},${g},${b})`;
        }
        const namedColors = {
            'black': 'rgb(0,0,0)',
            'white': 'rgb(255,255,255)',
            'gray': 'rgb(128,128,128)'
        };
        return namedColors[color] || null;
    };

    getColorLuminance = function(color) {
        if (!color) return 0;
        const rgb = color.match(/\d+/g).map(Number);
        if (!rgb || rgb.length < 3) return 0;
        return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
    };

function createProgressIndicator() {
    const indicator = document.createElement('div');
        indicator.id = 'print-progress-indicator';
        indicator.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: rgba(0, 0, 0, 0.7);
            color: white;
            padding: 16px 24px;
            border-radius: 8px;
            z-index: 999999;
            display: flex;
            align-items: center;
            backdrop-filter: blur(8px);
            font-size: 16px;
        `;

        indicator.innerHTML = `
            <div class="spinner" style="width: 20px; height: 20px; border: 3px solid #f3f3f3; border-radius: 50%; border-top: 3px solid #4CAF50; animation: spin 1s linear infinite; margin-right: 12px;"></div>
            <span>正在准备打印...</span>
        `;

        const style = document.createElement('style');
        style.textContent = `
            @keyframes spin {
                0% { transform: rotate(0deg); }
                100% { transform: rotate(360deg); }
            }
        `;
        document.head.appendChild(style);

        return indicator;
    }

    function showNotification(title, message, type = 'info') {
        const notification = document.createElement('div');
        const colors = {
            info: 'rgba(33, 150, 243, 0.9)',
            success: 'rgba(76, 175, 80, 0.9)',
            error: 'rgba(244, 67, 54, 0.9)',
            warning: 'rgba(255, 152, 0, 0.9)'
        };

        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: ${colors[type]};
            color: white;
            padding: 12px 16px;
            border-radius: 8px;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
            z-index: 999999;
            display: flex;
            align-items: center;
            opacity: 0;
            transform: translateY(-10px);
            transition: opacity 0.3s, transform 0.3s;
            max-width: 300px;
        `;

        notification.innerHTML = `
            <div style="margin-right: 10px; font-size: 18px;">
                ${type === 'info' ? 'ℹ️' : type === 'success' ? '✅' : type === 'error' ? '❌' : '⚠️'}
            </div>
            <div>
                <div style="font-weight: bold; margin-bottom: 2px;">${title}</div>
                <div>${message}</div>
            </div>
        `;

        document.body.appendChild(notification);

        // 使用requestAnimationFrame实现延迟，避免使用被覆盖的setTimeout
        function delay(ms) {
            return new Promise(resolve => {
                const start = Date.now();
                function check() {
                    if (Date.now() - start >= ms) {
                        resolve();
                    } else {
                        requestAnimationFrame(check);
                    }
                }
                check();
            });
        }

        // 显示弹窗
        delay(10).then(() => {
            notification.style.opacity = '1';
            notification.style.transform = 'translateY(0)';
        });

        // 3秒后隐藏弹窗
        delay(3000).then(() => {
            notification.style.opacity = '0';
            notification.style.transform = 'translateY(-10px)';

            // 等待动画完成后移除元素
            delay(300).then(() => {
                if (notification.parentNode) {
                    document.body.removeChild(notification);
                }
            });
        });
    }

    // 仅在用户点击时生成结构摘要，不包含文本、网址或 SVG 绘图数据。
    function describeLayout() {
        const paths = new Map();
        for (const el of document.querySelectorAll('svg,canvas,iframe,img,aside,section,nav,[role="toolbar"],button')) {
            if (el.ownerSVGElement || el.closest('#print-settings-overlay,#temp-print-container,#ysp-print-button')) continue;
            const {width, height} = el.getBoundingClientRect();
            if (!width || !height || getComputedStyle(el).visibility !== 'visible') continue;
            if (el.matches('svg,img') && width < 120) continue;
            const chain = [];
            for (let n = el; n && n !== document.body && chain.length < 8; n = n.parentElement) {
                const classes = [...n.classList].filter(c => /^[a-zA-Z_-][a-zA-Z0-9_-]{0,40}$/.test(c));
                chain.unshift([n.localName, ...classes.slice(0, 4)].join('.'));
            }
            const path = chain.join(' > ');
            if (!paths.has(path)) paths.set(path, {count: 0, size: Math.round(width) + 'x' + Math.round(height)});
            paths.get(path).count++;
        }
        return [...paths].map(([path, info]) => info.count + ' × ' + info.size + ' ' + path).join('\n') ||
            '未检测到可见谱面或工具栏';
    }

    function isScorePage() {
        return /^\/view\/[^/]+/.test(location.pathname);
    }

    function visibleRows(surface) {
        return [...surface.querySelectorAll('svg')].filter(svg =>
            !svg.ownerSVGElement && !svg.closest('button, [role="button"], [hidden]') &&
            svg.getBoundingClientRect().height > 0 && svg.getBoundingClientRect().width > 0 &&
            getComputedStyle(svg).visibility === 'visible'
        );
    }

    function findSurface() {
        const candidates = document.querySelectorAll('.nier-sheet .nier-ss, .at-surface, [data-score-surface], .score-surface');
        return [...candidates].find(el => !el.closest('#temp-print-container') && visibleRows(el).length);
    }

    const button = createPrintButton();
    button.id = 'ysp-print-button';
    button.type = 'button';
    const baseStyle = button.style.cssText;

    function syncButton() {
        if (!isScorePage()) {
            button.remove();
            return;
        }
        const panel = [...document.querySelectorAll('.side section.toolbar, .side .control, .control-panel, [data-score-toolbar]')]
            .find(el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
        const host = panel || document.body;
        if (button.parentNode === host) return;
        button.style.cssText = baseStyle + (panel ? '' :
            'position:fixed;right:16px;bottom:80px;width:auto;z-index:9999;');
        host.appendChild(button);
    }

    let pending = false;
    function scheduleSync() {
        if (pending) return;
        pending = true;
        requestAnimationFrame(() => {
            pending = false;
            syncButton();
        });
    }
    new MutationObserver(scheduleSync).observe(document.body, {childList: true, subtree: true});
    window.addEventListener('resize', scheduleSync);
    window.addEventListener('popstate', scheduleSync);
    window.navigation?.addEventListener('navigatesuccess', scheduleSync);
    syncButton();
})();
