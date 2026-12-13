/* حسابات الفاصوليا - تطبيق صفحة واحدة، من غير أي مكتبات خارجية */
(function () {
    'use strict';

    var KEY_MOVEMENTS = 'beans.movements.v1';
    var KEY_SETTINGS = 'beans.settings.v1';
    var KEY_DEALS = 'beans.deals.v1';
    var DEFAULTS = { boxWeight: 11, wage: 150, discount: 0.1 };
    var TYPES = [
        { value: 'buy', label: 'شراء من فلاح' },
        { value: 'sell', label: 'بيع لعميل' },
        { value: 'deal', label: 'حركة صفقة' }
    ];

    var nf = new Intl.NumberFormat('ar-EG-u-nu-latn', { maximumFractionDigits: 2 });
    var shortDate = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' });
    var longDate = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' });

    function round2(v) { return Math.round(v * 100) / 100; }
    function num(v) { return v == null || isNaN(v) ? '-' : nf.format(v); }
    function money(v) { return v == null || isNaN(v) ? '-' : nf.format(v) + ' ج.م'; }
    function kg(v) { return v == null || isNaN(v) ? '-' : nf.format(v) + ' كجم'; }
    function typeLabel(t) {
        for (var i = 0; i < TYPES.length; i++) if (TYPES[i].value === t) return TYPES[i].label;
        return 'شراء من فلاح';
    }

    function toNumber(raw) {
        if (raw == null) return undefined;
        var cleaned = String(raw)
            .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); })
            .replace(/[،,\s]/g, '')
            .replace(/٫/g, '.');
        if (!cleaned) return undefined;
        var value = Number(cleaned);
        return isFinite(value) ? value : undefined;
    }

    function pad(n) { return n < 10 ? '0' + n : String(n); }
    function todayISO() {
        var d = new Date();
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }
    function fmtDate(iso) {
        var d = new Date((iso || '') + 'T00:00:00');
        if (isNaN(d.getTime())) return iso || '';
        return d.getFullYear() === new Date().getFullYear() ? shortDate.format(d) : longDate.format(d);
    }
    function fmtMonth(month) {
        var parts = String(month).split('-');
        var d = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
        if (isNaN(d.getTime())) return month;
        return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { month: 'long', year: 'numeric' }).format(d);
    }
    function uid() { return 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
    function esc(text) {
        return String(text == null ? '' : text).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    // نفس حسابات الشيت
    function calc(m, settings) {
        var boxWeight = m.boxWeight != null ? m.boxWeight : settings.boxWeight;
        var boxesWeight = m.boxes == null ? undefined : round2(m.boxes * boxWeight);
        var discount = m.discount != null ? m.discount : settings.discount;
        var netTare = m.tare == null ? undefined : round2(m.tare * (1 - discount));
        var totalWeight = (m.boxes == null && m.tare == null) ? undefined : round2((boxesWeight || 0) + (netTare || 0));
        var purchase = (m.type === 'buy' && totalWeight != null && m.price != null) ? round2(totalWeight * m.price) : undefined;
        var workersWage = m.workers == null ? undefined : round2(m.workers * (m.wage != null ? m.wage : settings.wage));
        var parts = [];
        [workersWage, m.headWage, m.transport, m.other].forEach(function (v) { if (v != null) parts.push(v); });
        var expenses = parts.length ? round2(parts.reduce(function (a, b) { return a + b; }, 0)) : undefined;
        var sale = (totalWeight != null && m.salePrice != null) ? round2(totalWeight * m.salePrice) : undefined;
        var profit = (purchase != null && sale != null) ? round2(sale - purchase) : undefined;
        var remainingFarmer = purchase == null ? undefined : round2(purchase - (expenses || 0) - (m.paid || 0));
        var remainingCustomer = (m.type === 'sell' && sale != null) ? round2(sale - (m.paid || 0)) : undefined;
        return {
            boxWeight: boxWeight, boxesWeight: boxesWeight, netTare: netTare, totalWeight: totalWeight,
            purchase: purchase, workersWage: workersWage, expenses: expenses, sale: sale, profit: profit,
            remainingFarmer: remainingFarmer, remainingCustomer: remainingCustomer
        };
    }

    function totals(list, settings) {
        var t = { count: list.length, purchase: 0, sale: 0, expenses: 0, profit: 0 };
        list.forEach(function (m) {
            var c = calc(m, settings);
            t.purchase += c.purchase || 0;
            t.sale += c.sale || 0;
            t.expenses += c.expenses || 0;
            t.profit += c.profit || 0;
        });
        t.purchase = round2(t.purchase); t.sale = round2(t.sale); t.expenses = round2(t.expenses); t.profit = round2(t.profit);
        return t;
    }

    function accounts(list, settings) {
        var order = [], map = {};
        var sorted = list.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
        sorted.forEach(function (m) {
            var kind = m.type === 'sell' ? 'customer' : m.type === 'buy' ? 'farmer' : null;
            if (!kind) return;
            var name = (m.name || '').trim();
            if (!name) return;
            var key = kind + '|' + name;
            if (!map[key]) {
                map[key] = { name: name, kind: kind, total: 0, paid: 0, expenses: 0, remaining: 0 };
                order.push(key);
            }
            var row = map[key];
            var c = calc(m, settings);
            if (kind === 'farmer') {
                row.total += c.purchase || 0;
                row.expenses += c.expenses || 0;
                row.remaining += c.remainingFarmer || 0;
            } else {
                row.total += c.sale || 0;
                row.remaining += c.remainingCustomer || 0;
            }
            row.paid += m.paid || 0;
        });
        return order.map(function (key) {
            var row = map[key];
            row.total = round2(row.total); row.paid = round2(row.paid);
            row.expenses = round2(row.expenses); row.remaining = round2(row.remaining);
            return row;
        });
    }

    function dealRows(deals, list, settings) {
        return deals.map(function (deal) {
            var name = (deal.name || '').trim(), weight = 0, sale = 0, expenses = 0, count = 0;
            list.forEach(function (m) {
                if (m.type !== 'deal') return;
                if ((m.dealName || '').trim() !== name) return;
                var c = calc(m, settings);
                weight += c.totalWeight || 0; sale += c.sale || 0; expenses += c.expenses || 0; count += 1;
            });
            var net = round2(sale - expenses);
            var remaining = deal.landPrice == null ? undefined : round2(deal.landPrice - net);
            var status = remaining == null ? '' : remaining > 0 ? 'لسه ناقص' : remaining === 0 ? 'غطّت' : 'عدّت';
            return { deal: deal, weight: round2(weight), sale: round2(sale), expenses: round2(expenses), net: net, remaining: remaining, status: status, count: count };
        });
    }

    // ===== التخزين =====
    var storageOk = true;
    function read(key, fallback) {
        try {
            var raw = window.localStorage.getItem(key);
            if (!raw) return fallback;
            var parsed = JSON.parse(raw);
            return parsed == null ? fallback : parsed;
        } catch (e) {
            return fallback;
        }
    }
    function write(key, value) {
        try {
            window.localStorage.setItem(key, JSON.stringify(value));
            storageOk = true;
            return true;
        } catch (e) {
            storageOk = false;
            return false;
        }
    }

    var state = {
        movements: [],
        settings: { boxWeight: DEFAULTS.boxWeight, wage: DEFAULTS.wage, discount: DEFAULTS.discount },
        deals: [],
        tab: 'list',
        screen: 'list',
        editId: null,
        month: 'all',
        query: '',
        form: null,
        formError: '',
        confirmDelete: false,
        restoreText: '',
        restoreArmed: false,
        restoreError: '',
        message: ''
    };

    function loadAll() {
        var settings = read(KEY_SETTINGS, null);
        if (settings && typeof settings === 'object') {
            state.settings = {
                boxWeight: settings.boxWeight != null ? Number(settings.boxWeight) : DEFAULTS.boxWeight,
                wage: settings.wage != null ? Number(settings.wage) : DEFAULTS.wage,
                discount: settings.discount != null ? Number(settings.discount) : DEFAULTS.discount
            };
        }
        var deals = read(KEY_DEALS, []);
        state.deals = Array.isArray(deals) ? deals.filter(function (d) { return d && d.name; }) : [];
        var list = read(KEY_MOVEMENTS, []);
        state.movements = Array.isArray(list) ? list.filter(function (m) { return m && m.date; }) : [];
        // تأكيد إن التخزين شغال فعلاً
        try {
            window.localStorage.setItem('beans.probe.v1', String(Date.now()));
            storageOk = true;
        } catch (e) {
            storageOk = false;
        }
    }

    function saveMovements() { write(KEY_MOVEMENTS, state.movements); }
    function persistSettings() { write(KEY_SETTINGS, state.settings); }
    function saveDeals() { write(KEY_DEALS, state.deals); }

    function usedBytes() {
        var size = 0;
        [KEY_MOVEMENTS, KEY_SETTINGS, KEY_DEALS].forEach(function (key) {
            try {
                var raw = window.localStorage.getItem(key);
                if (raw) size += raw.length * 2;
            } catch (e) { /* ignore */ }
        });
        return size;
    }

    // ===== الرسم =====
    function el(id) { return document.getElementById(id); }

    function renderTabs() {
        var html = '';
        [['list', 'الحركة'], ['accounts', 'الحسابات'], ['deals', 'الصفقات'], ['settings', 'الإعدادات']].forEach(function (tab) {
            var active = state.tab === tab[0];
            html += '<button class="tab" role="tab" data-tab="' + tab[0] + '" aria-selected="' + (active ? 'true' : 'false') + '">' + tab[1] + '</button>';
        });
        el('tabs').innerHTML = html;
        var last = state.movements.length ? fmtDate(state.movements[0].date) : '';
        el('fact').textContent = state.movements.length ? (num(state.movements.length) + ' حركة · آخر حركة ' + last) : 'ابدأ بأول حركة';
        el('banner').innerHTML = storageOk ? '' :
            '<div class="warn">الحفظ على الموبايل مش شغال في المتصفح ده. البيانات هتضيع لو قفلت الصفحة. جرب تفتحها في كروم من غير وضع التصفح المتخفي.</div>';
    }

    function render() {
        renderTabs();
        if (state.screen === 'form') { renderForm(); return; }
        if (state.tab === 'accounts') { el('app').innerHTML = accountsView(); return; }
        if (state.tab === 'deals') { el('app').innerHTML = dealsView(); return; }
        if (state.tab === 'settings') { el('app').innerHTML = settingsView(); return; }
        el('app').innerHTML = listView();
    }

    function movementsSorted() {
        return state.movements.slice().sort(function (a, b) {
            return a.date === b.date ? (a.id < b.id ? 1 : -1) : a.date < b.date ? 1 : -1;
        });
    }

    function filtered() {
        var q = (state.query || '').trim();
        return movementsSorted().filter(function (m) {
            if (state.month !== 'all' && m.date.slice(0, 7) !== state.month) return false;
            if (!q) return true;
            return (m.name || '').indexOf(q) >= 0 || (m.dealName || '').indexOf(q) >= 0 ||
                (m.note || '').indexOf(q) >= 0 || (m.notes || '').indexOf(q) >= 0;
        });
    }

    function months() {
        var set = {};
        state.movements.forEach(function (m) { set[m.date.slice(0, 7)] = true; });
        return Object.keys(set).sort();
    }

    function listView() {
        var rows = filtered();
        var t = totals(rows, state.settings);
        var html = '<div class="stack">';
        html += '<button class="btn primary block" data-act="new">حركة جديدة</button>';
        html += '<dl class="facts">' +
            '<div><dt>عدد الحركات</dt><dd>' + num(t.count) + '</dd></div>' +
            '<div><dt>إجمالي الشراء</dt><dd>' + money(t.purchase) + '</dd></div>' +
            '<div><dt>إجمالي البيع</dt><dd>' + money(t.sale) + '</dd></div>' +
            '<div><dt>المصاريف</dt><dd>' + money(t.expenses) + '</dd></div>' +
            '<div><dt>الربح</dt><dd>' + money(t.profit) + '</dd></div>' +
            '</dl>';
        var ms = months();
        if (ms.length > 1) {
            html += '<div class="choices">';
            html += '<button class="choice" data-month="all" aria-pressed="' + (state.month === 'all') + '">كل الشهور</button>';
            ms.slice().reverse().forEach(function (m) {
                html += '<button class="choice" data-month="' + m + '" aria-pressed="' + (state.month === m) + '">' + fmtMonth(m) + '</button>';
            });
            html += '</div>';
        }
        if (state.movements.length > 3) {
            html += '<div class="field"><label for="q">دوّر على اسم</label>' +
                '<input id="q" type="text" value="' + esc(state.query) + '" placeholder="اسم أو بيان" oninput="UI.search(this.value)"></div>';
        }
        html += '<div id="rows">' + rowsView(rows) + '</div>';
        html += '</div>';
        return html;
    }

    function rowsView(rows) {
        if (!rows.length) {
            return '<div class="note">مفيش حركات هنا. اضغط «حركة جديدة» وسجل أول حركة، والوزن والإجمالي والمصاريف هيتحسبوا لوحدهم.</div>';
        }
        var html = '<div class="stack">';
        rows.forEach(function (m) {
            var c = calc(m, state.settings);
            var main = m.type === 'buy' ? money(c.purchase) : money(c.sale);
            var owed = m.type === 'buy' ? c.remainingFarmer : m.type === 'sell' ? c.remainingCustomer : undefined;
            var owedLabel = m.type === 'sell' ? 'متبقي على العميل' : 'متبقي للفلاح';
            html += '<button class="card" data-act="open" data-id="' + esc(m.id) + '">' +
                '<span class="row"><span class="name">' + esc(m.name || m.dealName || 'بدون اسم') + '</span><span class="meta">' + fmtDate(m.date) + '</span></span>' +
                '<span class="row"><span class="meta">' + typeLabel(m.type) + (c.totalWeight != null ? ' · ' + kg(c.totalWeight) : '') + '</span><span class="amount">' + main + '</span></span>' +
                (owed != null && owed !== 0 ? '<span class="row"><span></span><span class="chip open">' + owedLabel + ' ' + money(owed) + '</span></span>' : '') +
                (c.expenses != null ? '<span class="row"><span class="meta">مصاريف ' + money(c.expenses) + '</span><span class="meta">' + (m.boxes != null ? num(m.boxes) + ' بوكس' : '') + '</span></span>' : '') +
                '</button>';
        });
        html += '</div>';
        return html;
    }

    function accountsView() {
        var rows = accounts(state.movements, state.settings);
        if (!rows.length) {
            return '<div class="note">لسه مفيش حسابات. أول ما تسجل حركة شراء أو بيع، حساب كل اسم هيظهر هنا لوحده.</div>';
        }
        var farmers = rows.filter(function (r) { return r.kind === 'farmer'; });
        var customers = rows.filter(function (r) { return r.kind === 'customer'; });
        var owedFarmers = farmers.reduce(function (s, r) { return s + Math.max(0, r.remaining); }, 0);
        var owedCustomers = customers.reduce(function (s, r) { return s + Math.max(0, r.remaining); }, 0);
        var html = '<div class="stack">';
        html += '<dl class="facts"><div><dt>متبقي للفلاحين</dt><dd>' + money(owedFarmers) + '</dd></div>' +
            '<div><dt>متبقي على العملاء</dt><dd>' + money(owedCustomers) + '</dd></div></dl>';
        html += accountGroup('الفلاحين', farmers);
        html += accountGroup('العملاء', customers);
        html += '</div>';
        return html;
    }

    function accountGroup(title, rows) {
        if (!rows.length) return '';
        var html = '<section class="stack"><h2>' + title + '</h2>';
        rows.forEach(function (r) {
            html += '<div class="card static">' +
                '<span class="row"><span class="name">' + esc(r.name) + '</span>' +
                '<span class="chip' + (r.remaining > 0 ? ' open' : '') + '">' +
                (r.remaining > 0 ? 'عليه ' + money(r.remaining) : r.remaining < 0 ? 'ليه ' + money(-r.remaining) : 'مسدد') +
                '</span></span>' +
                '<span class="pairs">' +
                '<span class="pair"><span class="label">' + (r.kind === 'farmer' ? 'إجمالي الشراء' : 'إجمالي البيع') + '</span><span class="value">' + money(r.total) + '</span></span>' +
                '<span class="pair"><span class="label">المدفوع</span><span class="value">' + money(r.paid) + '</span></span>' +
                (r.kind === 'farmer' ? '<span class="pair"><span class="label">مصاريف مخصومة</span><span class="value">' + money(r.expenses) + '</span></span>' : '') +
                '<span class="pair"><span class="label">المتبقي</span><span class="value">' + money(r.remaining) + '</span></span>' +
                '</span></div>';
        });
        return html + '</section>';
    }

    function dealsView() {
        var rows = dealRows(state.deals, state.movements, state.settings);
        var html = '<div class="stack">';
        html += '<section class="group"><h2>صفقة جديدة</h2>' +
            '<div class="field"><label for="dn">اسم الصفقة</label><input id="dn" type="text" value="' + esc(state.newDealName || '') + '" placeholder="اسم الأرض أو الصفقة" oninput="UI.dealField(\'name\', this.value)"></div>' +
            '<div class="field"><label for="dp">سعر الأرض المتفق عليه</label><input id="dp" type="text" inputmode="decimal" value="' + esc(state.newDealPrice || '') + '" placeholder="بالجنيه" oninput="UI.dealField(\'price\', this.value)"></div>' +
            (state.dealError ? '<div class="err">' + esc(state.dealError) + '</div>' : '') +
            '<button class="btn primary" data-act="add-deal">إضافة الصفقة</button></section>';
        if (!rows.length) {
            html += '<div class="note">لسه مفيش صفقات. سجل الصفقة وسعر الأرض، وبعدها اختار «حركة صفقة» واسمها في الحركة، والمتبقي هيتحسب لوحده.</div>';
        }
        rows.forEach(function (r) {
            html += '<div class="card static">' +
                '<span class="row"><span class="name">' + esc(r.deal.name) + '</span><span class="chip' + (r.remaining != null && r.remaining > 0 ? ' open' : '') + '">' + (r.status || 'من غير سعر أرض') + '</span></span>' +
                '<span class="pairs">' +
                '<span class="pair"><span class="label">سعر الأرض</span><span class="value">' + money(r.deal.landPrice) + '</span></span>' +
                '<span class="pair"><span class="label">إجمالي الوزن</span><span class="value">' + kg(r.weight) + '</span></span>' +
                '<span class="pair"><span class="label">إجمالي البيع</span><span class="value">' + money(r.sale) + '</span></span>' +
                '<span class="pair"><span class="label">المصاريف</span><span class="value">' + money(r.expenses) + '</span></span>' +
                '<span class="pair"><span class="label">صافي البيع</span><span class="value">' + money(r.net) + '</span></span>' +
                '<span class="pair"><span class="label">المتبقي على الصفقة</span><span class="value">' + money(r.remaining) + '</span></span>' +
                '</span>' +
                '<span class="meta">' + (r.count ? num(r.count) + ' حركة مسجلة على الصفقة' : 'لسه مفيش حركات على الصفقة') + '</span>' +
                '<div><button class="btn ghost" data-act="del-deal" data-id="' + esc(r.deal.id) + '">حذف الصفقة</button></div>' +
                '</div>';
        });
        html += '</div>';
        return html;
    }

    function settingsView() {
        var kb = (usedBytes() / 1024).toFixed(1);
        var html = '<div class="stack">';
        html += '<section class="group"><h2>الحساب</h2>' +
            '<div class="field"><label for="bw">وزن البوكس بالكيلو</label><input id="bw" type="text" inputmode="decimal" value="' + esc(String(state.settings.boxWeight)) + '" oninput="UI.setting(\'boxWeight\', this.value)"></div>' +
            '<div class="field"><label for="wg">أجرة العامل بالجنيه</label><input id="wg" type="text" inputmode="decimal" value="' + esc(String(state.settings.wage)) + '" oninput="UI.setting(\'wage\', this.value)"></div>' +
            '<div class="field"><span class="label">الخصم الافتراضي على الفارط</span><div class="choices">' +
            '<button class="choice" data-discount="0.1" aria-pressed="' + (state.settings.discount === 0.1) + '">10%</button>' +
            '<button class="choice" data-discount="0.05" aria-pressed="' + (state.settings.discount === 0.05) + '">5%</button>' +
            '</div></div>' +
            '<button class="btn primary" data-act="save-settings">حفظ الإعدادات</button>' +
            (state.message ? '<div class="meta">' + esc(state.message) + '</div>' : '') +
            '<div class="note">تغيير الوزن أو الأجرة بيأثر على الحركات الجديدة بس. الحركة اللي ليها وزن بوكس أو أجرة محفوظة بتفضل بقيمتها.</div>' +
            '</section>';
        html += '<section class="group"><h2>طريقة الحساب</h2><div class="note">' +
            'الوزن من البوكسات = عدد البوكسات × وزن البوكس. الخصم على الوزن الفارط بس، مش على البوكسات. الإجمالي = إجمالي الوزن × سعر الكيلو. ' +
            'المصاريف = أجرة العمال + رئيس العمال + المواصلات + مصاريف تانية. المتبقي للفلاح = الإجمالي − المصاريف − المدفوع.' +
            '</div></section>';
        html += '<section class="group"><h2>نسخة احتياطية</h2>' +
            '<div class="meta">البيانات محفوظة على الموبايل ده. انسخ النسخة دي واحفظها عندك من وقت للتاني، ولو غيّرت الموبايل الصقها في الخانة اللي تحت.</div>' +
            '<textarea class="mono" id="backup" rows="5" readonly>' + esc(backupText()) + '</textarea>' +
            '<div><button class="btn" data-act="copy">انسخ النسخة الاحتياطية</button></div>' +
            '<textarea class="mono" id="restore" rows="4" placeholder="الصق هنا النسخة الاحتياطية" oninput="UI.restoreField(this.value)">' + esc(state.restoreText) + '</textarea>' +
            (state.restoreError ? '<div class="err">' + esc(state.restoreError) + '</div>' : '') +
            '<div><button class="btn" data-act="restore">' + (state.restoreArmed ? 'متأكد؟ ده هيستبدل البيانات الحالية' : 'استرجاع البيانات') + '</button></div>' +
            '</section>';
        html += '<section class="group"><h2>المساحة</h2><dl class="facts">' +
            '<div><dt>حركات محفوظة</dt><dd>' + num(state.movements.length) + '</dd></div>' +
            '<div><dt>المساحة المستخدمة</dt><dd>' + kb + ' كيلوبايت</dd></div>' +
            '</dl><div class="meta">' + (storageOk ? 'الحفظ على الموبايل شغال.' : 'الحفظ مش شغال في المتصفح ده.') + '</div></section>';
        html += '</div>';
        return html;
    }

    function backupText() {
        return JSON.stringify({ app: 'beans', version: 1, settings: state.settings, deals: state.deals, movements: state.movements });
    }

    // ===== شاشة الحركة =====
    function emptyForm() {
        return {
            id: uid(), date: todayISO(), type: 'buy', name: '', note: '',
            boxes: '', boxWeight: String(state.settings.boxWeight), tare: '', discount: state.settings.discount,
            price: '', workers: '', wage: String(state.settings.wage), headWage: '', transport: '', other: '',
            salePrice: '', paid: '', dealName: '', notes: '', showSale: false
        };
    }

    function formFromMovement(m) {
        return {
            id: m.id, date: m.date, type: m.type, name: m.name || '', note: m.note || '',
            boxes: m.boxes == null ? '' : String(m.boxes),
            boxWeight: String(m.boxWeight != null ? m.boxWeight : state.settings.boxWeight),
            tare: m.tare == null ? '' : String(m.tare),
            discount: m.discount != null ? m.discount : state.settings.discount,
            price: m.price == null ? '' : String(m.price),
            workers: m.workers == null ? '' : String(m.workers),
            wage: String(m.wage != null ? m.wage : state.settings.wage),
            headWage: m.headWage == null ? '' : String(m.headWage),
            transport: m.transport == null ? '' : String(m.transport),
            other: m.other == null ? '' : String(m.other),
            salePrice: m.salePrice == null ? '' : String(m.salePrice),
            paid: m.paid == null ? '' : String(m.paid),
            dealName: m.dealName || '', notes: m.notes || '',
            showSale: m.salePrice != null
        };
    }

    function draftFromForm(f) {
        return {
            id: f.id,
            date: f.date || todayISO(),
            type: f.type,
            name: (f.name || '').trim(),
            note: (f.note || '').trim() || undefined,
            boxes: toNumber(f.boxes),
            boxWeight: toNumber(f.boxWeight) === state.settings.boxWeight ? undefined : toNumber(f.boxWeight),
            tare: toNumber(f.tare),
            discount: f.discount,
            price: toNumber(f.price),
            workers: toNumber(f.workers),
            wage: toNumber(f.wage) === state.settings.wage ? undefined : toNumber(f.wage),
            headWage: toNumber(f.headWage),
            transport: toNumber(f.transport),
            other: toNumber(f.other),
            salePrice: toNumber(f.salePrice),
            paid: toNumber(f.paid),
            dealName: f.type === 'deal' ? ((f.dealName || '').trim() || undefined) : undefined,
            notes: (f.notes || '').trim() || undefined
        };
    }

    function renderForm() {
        var f = state.form;
        var isBuy = f.type === 'buy';
        var isSell = f.type === 'sell';
        var editing = state.editId != null;
        var html = '<div class="stack">';
        html += '<div class="bar"><button class="btn ghost" data-act="back">رجوع</button><span class="title">' + (editing ? 'تعديل الحركة' : 'حركة جديدة') + '</span></div>';
        html += '<div class="summary" id="panel">' + panelHtml() + '</div>';

        html += '<div class="field"><span class="label">نوع الحركة</span><div class="choices">';
        TYPES.forEach(function (t) {
            html += '<button class="choice" data-type="' + t.value + '" aria-pressed="' + (f.type === t.value) + '">' + t.label + '</button>';
        });
        html += '</div></div>';

        html += '<div class="field"><label for="f-date">التاريخ</label><input id="f-date" type="date" value="' + esc(f.date) + '" oninput="UI.field(\'date\', this.value)"></div>';
        html += '<div class="field"><label for="f-name">' + (isSell ? 'اسم العميل' : 'الاسم') + '</label><input id="f-name" type="text" value="' + esc(f.name) + '" placeholder="' + (isSell ? 'اسم العميل' : 'اسم الفلاح') + '" oninput="UI.field(\'name\', this.value)"></div>';
        html += '<div class="field"><label for="f-note">البيان</label><input id="f-note" type="text" value="' + esc(f.note) + '" oninput="UI.field(\'note\', this.value)"></div>';

        if (f.type === 'deal') {
            html += '<div class="field"><label for="f-deal">اسم الصفقة</label><input id="f-deal" type="text" value="' + esc(f.dealName) + '" placeholder="اسم الصفقة" oninput="UI.field(\'dealName\', this.value)"></div>';
            if (state.deals.length) {
                html += '<div class="choices">';
                state.deals.forEach(function (d) {
                    html += '<button class="choice" data-deal="' + esc(d.name) + '" aria-pressed="' + (f.dealName === d.name) + '">' + esc(d.name) + '</button>';
                });
                html += '</div>';
            }
        }

        html += '<section class="group"><h2>الوزن</h2>' +
            '<div class="grid2">' +
            '<div class="field"><label for="f-boxes">عدد البوكسات</label><input id="f-boxes" type="text" inputmode="decimal" value="' + esc(f.boxes) + '" oninput="UI.field(\'boxes\', this.value)"></div>' +
            '<div class="field"><label for="f-bw">وزن البوكس (كجم)</label><input id="f-bw" type="text" inputmode="decimal" value="' + esc(f.boxWeight) + '" oninput="UI.field(\'boxWeight\', this.value)"></div>' +
            '</div>' +
            '<div class="field"><label for="f-tare">الوزن فارط / خيش / قشولة</label><input id="f-tare" type="text" inputmode="decimal" value="' + esc(f.tare) + '" oninput="UI.field(\'tare\', this.value)"></div>' +
            '<div class="field"><span class="label">الخصم على الفارط</span><div class="choices">' +
            '<button class="choice" data-discount="0.1" aria-pressed="' + (f.discount === 0.1) + '">10%</button>' +
            '<button class="choice" data-discount="0.05" aria-pressed="' + (f.discount === 0.05) + '">5%</button>' +
            '</div></div>' +
            '</section>';

        if (isBuy) {
            html += '<section class="group"><h2>السعر</h2>' +
                '<div class="field"><label for="f-price">سعر الكيلو</label><input id="f-price" type="text" inputmode="decimal" value="' + esc(f.price) + '" oninput="UI.field(\'price\', this.value)"></div>' +
                '</section>';
        }

        html += '<section class="group"><h2>المصاريف</h2>' +
            '<div class="grid2">' +
            '<div class="field"><label for="f-workers">عدد العمال</label><input id="f-workers" type="text" inputmode="numeric" value="' + esc(f.workers) + '" oninput="UI.field(\'workers\', this.value)"></div>' +
            '<div class="field"><label for="f-wage">أجرة العامل</label><input id="f-wage" type="text" inputmode="decimal" value="' + esc(f.wage) + '" oninput="UI.field(\'wage\', this.value)"></div>' +
            '</div>' +
            '<div class="grid2">' +
            '<div class="field"><label for="f-head">أجرة رئيس العمال</label><input id="f-head" type="text" inputmode="decimal" value="' + esc(f.headWage) + '" oninput="UI.field(\'headWage\', this.value)"></div>' +
            '<div class="field"><label for="f-transport">المواصلات</label><input id="f-transport" type="text" inputmode="decimal" value="' + esc(f.transport) + '" oninput="UI.field(\'transport\', this.value)"></div>' +
            '</div>' +
            '<div class="field"><label for="f-other">مصاريف تانية</label><input id="f-other" type="text" inputmode="decimal" value="' + esc(f.other) + '" oninput="UI.field(\'other\', this.value)"></div>' +
            '</section>';

        if (isBuy && !f.showSale) {
            html += '<div><button class="btn ghost" data-act="show-sale">بيع مباشر في نفس الحركة</button></div>';
        } else {
            html += '<section class="group"><h2>البيع</h2>' +
                '<div class="field"><label for="f-sale">سعر البيع للكيلو</label><input id="f-sale" type="text" inputmode="decimal" value="' + esc(f.salePrice) + '" oninput="UI.field(\'salePrice\', this.value)"></div>' +
                '</section>';
        }

        html += '<section class="group"><h2>المدفوع</h2>' +
            '<div class="field"><label for="f-paid">المدفوع</label><input id="f-paid" type="text" inputmode="decimal" value="' + esc(f.paid) + '" oninput="UI.field(\'paid\', this.value)"></div>' +
            '</section>';

        html += '<section class="group"><h2>ملاحظات</h2>' +
            '<div class="field"><label for="f-notes">ملاحظات</label><input id="f-notes" type="text" value="' + esc(f.notes) + '" oninput="UI.field(\'notes\', this.value)"></div>' +
            '</section>';

        if (state.formError) html += '<div class="warn">' + esc(state.formError) + '</div>';
        html += '<button class="btn primary block" data-act="save">حفظ الحركة</button>';
        html += '<div><button class="btn ghost" data-act="back">إلغاء</button></div>';
        if (editing) {
            html += '<div><button class="btn danger" data-act="delete">' + (state.confirmDelete ? 'متأكد؟ اضغط تاني للحذف' : 'حذف الحركة') + '</button></div>';
        }
        html += '</div>';
        el('app').innerHTML = html;
    }

    function panelHtml() {
        var f = state.form;
        var d = draftFromForm(f);
        var c = calc(d, state.settings);
        var isBuy = f.type === 'buy';
        return '<span class="pair"><span class="label">إجمالي الوزن</span><span class="value">' + kg(c.totalWeight) + '</span></span>' +
            '<span class="pair"><span class="label">' + (isBuy ? 'الإجمالي' : 'إجمالي البيع') + '</span><span class="value">' + (isBuy ? money(c.purchase) : money(c.sale)) + '</span></span>' +
            '<span class="pair"><span class="label">المصاريف</span><span class="value">' + money(c.expenses || 0) + '</span></span>' +
            '<span class="pair"><span class="label">' + (f.type === 'sell' ? 'متبقي على العميل' : 'متبقي للفلاح') + '</span><span class="value">' + (f.type === 'sell' ? money(c.remainingCustomer) : money(c.remainingFarmer)) + '</span></span>';
    }

    function updatePanel() {
        var panel = el('panel');
        if (panel) panel.innerHTML = panelHtml();
    }

    // ===== الأحداث =====
    var UI = {
        field: function (key, value) {
            if (!state.form) return;
            state.form[key] = value;
            updatePanel();
        },
        search: function (value) {
            state.query = value;
            var rows = el('rows');
            if (rows) rows.innerHTML = rowsView(filtered());
        },
        setting: function (key, value) {
            var n = toNumber(value);
            if (n == null) return;
            state.settings[key] = n;
        },
        dealField: function (key, value) {
            if (key === 'name') state.newDealName = value; else state.newDealPrice = value;
        },
        restoreField: function (value) {
            state.restoreText = value;
            state.restoreArmed = false;
        }
    };
    window.UI = UI;

    function openForm(id) {
        state.screen = 'form';
        state.editId = id || null;
        state.confirmDelete = false;
        state.formError = '';
        var m = id ? state.movements.filter(function (x) { return x.id === id; })[0] : null;
        state.form = m ? formFromMovement(m) : emptyForm();
        render();
        window.scrollTo(0, 0);
    }

    function closeForm() {
        state.screen = 'list';
        state.editId = null;
        state.form = null;
        state.formError = '';
        state.confirmDelete = false;
        render();
    }

    function saveForm() {
        var f = state.form;
        var d = draftFromForm(f);
        if (!d.name) {
            state.formError = f.type === 'sell' ? 'اكتب اسم العميل.' : 'اكتب الاسم.';
            renderForm();
            return;
        }
        if (f.type === 'deal' && !d.dealName) {
            state.formError = 'اكتب اسم الصفقة.';
            renderForm();
            return;
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) {
            state.formError = 'اختار التاريخ.';
            renderForm();
            return;
        }
        var found = false;
        state.movements = state.movements.map(function (m) {
            if (m.id === d.id) { found = true; return d; }
            return m;
        });
        if (!found) state.movements.push(d);
        saveMovements();
        closeForm();
    }

    function deleteForm() {
        if (!state.confirmDelete) {
            state.confirmDelete = true;
            renderForm();
            return;
        }
        state.movements = state.movements.filter(function (m) { return m.id !== state.editId; });
        saveMovements();
        closeForm();
    }

    function addDeal() {
        var name = (state.newDealName || '').trim();
        if (!name) { state.dealError = 'اكتب اسم الصفقة.'; render(); return; }
        var exists = state.deals.some(function (d) { return d.name === name; });
        if (exists) { state.dealError = 'الاسم ده موجود بالفعل.'; render(); return; }
        state.deals.push({ id: uid(), name: name, landPrice: toNumber(state.newDealPrice) });
        saveDeals();
        state.newDealName = ''; state.newDealPrice = ''; state.dealError = '';
        render();
    }

    function removeDeal(id) {
        state.deals = state.deals.filter(function (d) { return d.id !== id; });
        saveDeals();
        render();
    }

    function saveSettings() {
        persistSettings();
        state.message = 'اتحفظت الإعدادات.';
        render();
    }

    function copyBackup() {
        var text = backupText();
        var area = el('backup');
        if (area) { area.value = text; area.select(); }
        var done = false;
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () {
                state.message = 'النسخة اتنسخت.';
                render();
            }, function () { fallbackCopy(text); });
            done = true;
        }
        if (!done) fallbackCopy(text);
    }

    function fallbackCopy(text) {
        try {
            var area = document.createElement('textarea');
            area.value = text;
            area.style.position = 'absolute';
            area.style.opacity = '0';
            document.body.appendChild(area);
            area.select();
            document.execCommand('copy');
            document.body.removeChild(area);
            state.message = 'النسخة اتنسخت.';
        } catch (e) {
            state.message = 'مقدرتش أنسخ لوحدي. امسك النص وانسخه من الخانة.';
        }
        render();
    }

    function restoreBackup() {
        if (!state.restoreArmed) {
            state.restoreArmed = true;
            render();
            return;
        }
        try {
            var payload = JSON.parse(state.restoreText);
            if (!payload || !Array.isArray(payload.movements)) throw new Error('bad');
            if (payload.settings) {
                state.settings = {
                    boxWeight: Number(payload.settings.boxWeight != null ? payload.settings.boxWeight : DEFAULTS.boxWeight),
                    wage: Number(payload.settings.wage != null ? payload.settings.wage : DEFAULTS.wage),
                    discount: Number(payload.settings.discount != null ? payload.settings.discount : DEFAULTS.discount)
                };
            }
            if (Array.isArray(payload.deals)) state.deals = payload.deals.filter(function (d) { return d && d.name; });
            state.movements = payload.movements.filter(function (m) { return m && m.date; }).map(function (m) {
                if (!m.id) m.id = uid();
                return m;
            });
            saveMovements(); saveDeals(); persistSettings();
            state.restoreError = ''; state.restoreText = ''; state.restoreArmed = false;
            state.message = 'اترجعت البيانات.';
        } catch (e) {
            state.restoreError = 'الكلام اللي لصقته مش نسخة احتياطية صحيحة.';
            state.restoreArmed = false;
        }
        render();
    }

    document.addEventListener('click', function (event) {
        var target = event.target.closest('[data-tab],[data-act],[data-type],[data-discount],[data-deal],[data-month]');
        if (!target) return;
        if (target.hasAttribute('data-tab')) {
            state.tab = target.getAttribute('data-tab');
            state.screen = 'list';
            state.message = '';
            render();
            window.scrollTo(0, 0);
            return;
        }
        if (target.hasAttribute('data-month')) {
            state.month = target.getAttribute('data-month');
            render();
            return;
        }
        if (target.hasAttribute('data-type')) {
            var type = target.getAttribute('data-type');
            state.form.type = type;
            if (type !== 'buy') state.form.showSale = true;
            renderForm();
            return;
        }
        if (target.hasAttribute('data-discount')) {
            var value = Number(target.getAttribute('data-discount'));
            if (state.screen === 'form' && state.form) {
                state.form.discount = value;
                renderForm();
            } else {
                state.settings.discount = value;
                render();
            }
            return;
        }
        if (target.hasAttribute('data-deal')) {
            state.form.dealName = target.getAttribute('data-deal');
            renderForm();
            return;
        }
        var act = target.getAttribute('data-act');
        if (act === 'new') { openForm(null); return; }
        if (act === 'open') { openForm(target.getAttribute('data-id')); return; }
        if (act === 'back') { closeForm(); return; }
        if (act === 'save') { saveForm(); return; }
        if (act === 'delete') { deleteForm(); return; }
        if (act === 'show-sale') { state.form.showSale = true; renderForm(); return; }
        if (act === 'add-deal') { addDeal(); return; }
        if (act === 'del-deal') { removeDeal(target.getAttribute('data-id')); return; }
        if (act === 'save-settings') { saveSettings(); return; }
        if (act === 'copy') { copyBackup(); return; }
        if (act === 'restore') { restoreBackup(); return; }
    });

    function init() {
        loadAll();
        render();
    }

    window.Beans = {
        calc: calc, totals: totals, accounts: accounts, dealRows: dealRows, toNumber: toNumber,
        money: money, kg: kg, num: num, fmtDate: fmtDate
    };

    if (!window.__BEANS_TEST__) {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
        else init();
    }
})();
