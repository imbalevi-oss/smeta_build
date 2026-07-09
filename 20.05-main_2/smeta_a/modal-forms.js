/**
 * Утилиты для удобных модальных форм в админ-панели
 */
(function (global) {
    'use strict';

    const STATUS_OPTIONS = [
        { value: 'Доступен', label: '✅ Доступен' },
        { value: 'Обратите внимание', label: '⚠️ Обратите внимание' },
        { value: 'Нельзя применять', label: '❌ Нельзя применять' }
    ];

    /** Режимы триггерных кодов — единый справочник для форм и таблицы */
    const TRIGGER_MODES = [
        {
            value: 'block',
            icon: '🚫',
            shortLabel: 'Запрет',
            selectLabel: 'Запретить связанные коды',
            hint: 'Если в смете есть триггерный шифр и указанный связанный код — связанный код получит статус «Нельзя применять».'
        },
        {
            value: 'require',
            icon: '📌',
            shortLabel: 'Обязательно',
            selectLabel: 'Требовать связанный код в смете',
            hint: 'Если триггерный шифр есть, а связанного кода нет — на триггере будет «Обратите внимание» (нужно добавить связанный код).'
        },
        {
            value: 'warn',
            icon: '⚠️',
            shortLabel: 'Внимание: триггер',
            selectLabel: 'Всегда проверять сам триггерный шифр',
            hint: 'Любое появление триггерного шифра в смете помечается «Обратите внимание». Связанные коды не обязательны.'
        },
        {
            value: 'warn_target',
            icon: '⚠️',
            shortLabel: 'Внимание: связанный',
            selectLabel: 'Проверять связанный код при совпадении',
            hint: 'Если в смете одновременно есть триггер и связанный код — связанный код получит «Обратите внимание».'
        },
        {
            value: 'warn_missing',
            icon: '💡',
            shortLabel: 'Нет связи',
            selectLabel: 'Напомнить, если связанного кода нет',
            hint: 'Если триггер есть, а связанного кода нет — мягкое предупреждение на триггере (без жёсткого требования).'
        }
    ];

    const TRIGGER_MODE_MAP = Object.fromEntries(TRIGGER_MODES.map(m => [m.value, m]));

    function getTriggerMode(value) {
        return TRIGGER_MODE_MAP[value] || null;
    }

    function triggerModeSelect({ id, value = 'block' }) {
        return select({
            id,
            value,
            options: TRIGGER_MODES.map(m => ({
                value: m.value,
                label: `${m.icon} ${m.selectLabel}`
            }))
        });
    }

    function bindTriggerModeHint(selectId, hintId = 'triggerModeHint') {
        const sel = document.getElementById(selectId);
        const hint = document.getElementById(hintId);
        if (!sel || !hint) return;
        const update = () => {
            const mode = getTriggerMode(sel.value);
            hint.textContent = mode?.hint || '';
        };
        sel.addEventListener('change', update);
        update();
    }

    function esc(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function field({ label, hint, required, content, className = '', id = '' }) {
        const req = required ? ' <span class="mf-required">*</span>' : '';
        const hintHtml = hint ? `<p class="mf-hint">${hint}</p>` : '';
        return `
            <div class="mf-field ${className}" ${id ? `id="${id}"` : ''}>
                ${label ? `<label class="mf-label">${label}${req}</label>` : ''}
                ${content}
                ${hintHtml}
            </div>
        `;
    }

    function input(attrs = {}) {
        const {
            id, type = 'text', placeholder = '', value = '', className = '',
            readonly = false, disabled = false, step, min, max, autocomplete
        } = attrs;
        const extra = [
            id ? `id="${esc(id)}"` : '',
            `type="${esc(type)}"`,
            placeholder ? `placeholder="${esc(placeholder)}"` : '',
            value !== '' && value !== undefined ? `value="${esc(value)}"` : '',
            className ? `class="mf-input ${esc(className)}"` : 'class="mf-input"',
            readonly ? 'readonly' : '',
            disabled ? 'disabled' : '',
            step !== undefined ? `step="${step}"` : '',
            min !== undefined ? `min="${min}"` : '',
            max !== undefined ? `max="${max}"` : '',
            autocomplete ? `autocomplete="${esc(autocomplete)}"` : ''
        ].filter(Boolean).join(' ');
        return `<input ${extra}>`;
    }

    function textarea(attrs = {}) {
        const { id, rows = 3, placeholder = '', value = '', className = '' } = attrs;
        return `<textarea
            ${id ? `id="${esc(id)}"` : ''}
            rows="${rows}"
            ${placeholder ? `placeholder="${esc(placeholder)}"` : ''}
            class="mf-input mf-textarea ${esc(className)}"
        >${esc(value)}</textarea>`;
    }

    function select(attrs = {}) {
        const { id, className = '', options = [], value } = attrs;
        const opts = options.map(o => {
            const selected = value !== undefined && String(o.value) === String(value) ? ' selected' : '';
            return `<option value="${esc(o.value)}"${selected}>${o.label}</option>`;
        }).join('');
        return `<select ${id ? `id="${esc(id)}"` : ''} class="mf-input mf-select ${esc(className)}">${opts}</select>`;
    }

    function statusSelect(id, value = 'Доступен') {
        return select({ id, options: STATUS_OPTIONS, value });
    }

    function checkbox({ id, label, checked = false, className = '' }) {
        return `
            <label class="mf-checkbox ${className}">
                <input type="checkbox" ${id ? `id="${esc(id)}"` : ''} ${checked ? 'checked' : ''}>
                <span>${label}</span>
            </label>
        `;
    }

    function codeInput({ id, placeholder = 'Например: 1.21-1303-33-6/1', value = '', className = 'font-mono', extraClass = '' }) {
        const classes = [className, extraClass].filter(Boolean).join(' ');
        return `
            <div class="mf-input-icon">
                <i class="fas fa-hashtag"></i>
                ${input({ id, placeholder, value, className: classes })}
            </div>
        `;
    }

    function section({ title, icon, content, className = '' }) {
        return `
            <section class="mf-section ${className}">
                ${title ? `<div class="mf-section-title">${icon ? `<i class="fas ${icon}"></i>` : ''}${title}</div>` : ''}
                <div class="mf-section-body">${content}</div>
            </section>
        `;
    }

    function row(...cells) {
        return `<div class="mf-row">${cells.join('')}</div>`;
    }

    function footer({ cancelAction = 'closeModal', submitAction, submitLabel = 'Сохранить', submitIcon = 'fa-save', submitClass = 'btn-primary', extra = '' }) {
        return `
            <button type="button" class="btn-outline" onclick="${cancelAction}()">
                <i class="fas fa-times"></i> Отмена
            </button>
            ${extra}
            <button type="button" class="${submitClass}" onclick="${submitAction}()">
                <i class="fas ${submitIcon}"></i> ${submitLabel}
            </button>
        `;
    }

    function setModalSize(size = 'md') {
        const container = document.getElementById('modalContainer');
        if (!container) return;
        container.classList.remove('modal-sm', 'modal-md', 'modal-lg', 'modal-xl');
        const map = { sm: 'modal-sm', md: 'modal-md', lg: 'modal-lg', xl: 'modal-xl' };
        container.classList.add(map[size] || 'modal-md');
    }

    function setModalContent({ body = '', footerHtml = '' }) {
        const bodyEl = document.getElementById('modalBody');
        const footerEl = document.getElementById('modalFooter');
        if (bodyEl) bodyEl.innerHTML = body;
        if (footerEl) {
            if (footerHtml) {
                footerEl.innerHTML = footerHtml;
                footerEl.classList.remove('hidden');
            } else {
                footerEl.innerHTML = '';
                footerEl.classList.add('hidden');
            }
        }
        clearFieldErrors();
    }

    function focusFirstField(modalId = 'modal') {
        const modal = document.getElementById(modalId);
        if (!modal) return;
        requestAnimationFrame(() => {
            const el = modal.querySelector('.mf-input:not([disabled]):not([readonly]), input:not([type="hidden"]):not([disabled]):not([readonly]), textarea:not([disabled]), select:not([disabled])');
            el?.focus();
        });
    }

    function clearFieldErrors() {
        document.querySelectorAll('#modal .mf-field.is-invalid, #modal .mf-input.is-invalid').forEach(el => {
            el.classList.remove('is-invalid');
        });
        document.querySelectorAll('#modal .mf-error').forEach(el => el.remove());
    }

    function showFieldError(fieldId, message) {
        const el = document.getElementById(fieldId);
        if (!el) return false;
        const wrap = el.closest('.mf-field') || el.closest('.form-group') || el.parentElement;
        wrap?.classList.add('is-invalid');
        el.classList.add('is-invalid');
        const err = document.createElement('p');
        err.className = 'mf-error';
        err.textContent = message;
        wrap?.appendChild(err);
        el.focus();
        return false;
    }

    function validateRequired(fields) {
        clearFieldErrors();
        for (const { id, message } of fields) {
            const el = document.getElementById(id);
            const value = el?.type === 'checkbox' ? el.checked : (el?.value || '').trim();
            if (!value) {
                showFieldError(id, message || 'Обязательное поле');
                return false;
            }
        }
        return true;
    }

    function bindCoefficientToggle(checkboxId, containerId) {
        const checkbox = document.getElementById(checkboxId);
        const container = document.getElementById(containerId);
        if (!checkbox || !container) return;
        const toggle = () => container.classList.toggle('hidden', !checkbox.checked);
        checkbox.addEventListener('change', toggle);
        toggle();
    }

    global.ModalForms = {
        esc,
        field,
        input,
        textarea,
        select,
        statusSelect,
        checkbox,
        codeInput,
        section,
        row,
        footer,
        setModalSize,
        setModalContent,
        focusFirstField,
        clearFieldErrors,
        showFieldError,
        validateRequired,
        bindCoefficientToggle,
        STATUS_OPTIONS,
        TRIGGER_MODES,
        getTriggerMode,
        triggerModeSelect,
        bindTriggerModeHint
    };
})(window);
