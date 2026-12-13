const months = 'Январь Февраль Март Апрель Май Июнь Июль Август Сентябрь Октябрь Ноябрь Декабрь'.split(' ');
function titleOf(sheet) {
    return months[sheet.month-1] + ' ' + sheet.year;
}

function downloadSheets(sheets) {
    if (!sheets.length) return alert('Отметьте табели для скачивания.');
    const name = sheets.length === 1 ? 'Табель ' + titleOf(sheets[0]) : 'Табели';
    XLSX.writeFile(exportExcel(sheets),name + '.xlsx',{compression:true});
}

function colorDay(cell,day) {
    const code = normalizeDayCode(day.code);
    cell.className = code === 'В' ? 'off' : code === 'О' ? 'leave' : '';
    try {
        const minutes = parseTime(day.time);
        if (minutes > 1440 || (minutes && (!code || code === 'О' || code === 'В')) ||
            (!minutes && code === 'Ф') || (code && !/^\p{L}+$/u.test(code))) cell.className = 'bad';
    } catch {
        cell.className = 'bad';
    }
}

// Две строки на человека. Итоги остаются прежними до явного расчёта.
function drawGrid(target,sheet,readonly = false) {
    const left = target.scrollLeft;
    const top = target.scrollTop;
    target.replaceChildren();
    const table = elem('table',target,'','grid');
    const header = table.createTHead().insertRow();
    elem('th',header,'Сотрудник');
    const count = sheet.half ? 15 : daysInMonth(sheet.year,sheet.month);
    for (let day = 1; day <= count; day++) {
        const index = (calendarDate(sheet.year,sheet.month,day).getUTCDay()+6)%7;
        elem('small',elem('th',header,day,index >= 5 ? 'weekend' : ''),weekdays[index]);
        if (day === 15) elem('th',header,'Итого 1–15','total');
    }
    if (!sheet.half) elem('th',header,'За месяц','total');
    const body = table.createTBody();
    for (const row of sheet.rows) {
        const upper = body.insertRow();
        const lower = body.insertRow();
        const name = upper.insertCell();
        name.rowSpan = 2;
        name.textContent = row.name;
        elem('small',name,[row.position,row.rate].filter(Boolean).join(' · '));
        function showTotals(key) {
            const total = row.totals?.[key];
            const time = total ? formatTime(total.minutes) : row.original[key].time;
            const codes = total ? excelCodes(total.codes) : row.original[key].code;
            elem('td',upper,time || '—','total');
            elem('td',lower,codes || '—','total');
        }
        row.days.slice(0,count).forEach((day,i) => {
            const cells = [upper.insertCell(),lower.insertCell()];
            const date = calendarDate(sheet.year,sheet.month,i+1).toISOString().slice(0,10);
            const inactive = date < row.start || (row.end && date > row.end);
            ['time','code'].forEach((field,j) => {
                const cell = cells[j];
                if (inactive) {
                    cell.className = 'inactive';
                    return;
                }
                colorDay(cell,day);
                if (readonly) {
                    cell.textContent = day[field];
                    return;
                }
                const input = elem('input',cell);
                input.value = day[field];
                input.setAttribute('aria-label',row.name + ', ' + (i+1) + (j ? ', код' : ', время'));
                input.oninput = () => {
                    day[field] = input.value.trim().toUpperCase();
                    cells.forEach(item => colorDay(item,day));
                    target.parentElement.querySelector('.result').textContent = 'Есть изменения. Проверьте или пересчитайте итоги.';
                };
            });
            if (i === 14) showTotals('first');
        });
        if (!sheet.half) showTotals('full');
    }
    target.scrollTo(left,top);
}

// У редакторов независимые переменные sheet и source, но общие правила расчёта.
function setupSheet(panel,external) {
    let sheet;
    let source;
    elem('h1',panel,external ? 'Обработка Excel' : 'Табель подразделения');
    const card = elem('div',panel,'','card');
    const tools = elem('div',card,'','tools');
    const month = elem('select',elem('label',tools,'Месяц'));
    months.forEach((name,i) => month.add(new Option(name,i+1)));
    month.value = currentMonth;
    const year = elem('input',elem('label',tools,'Год'),'','year');
    year.type = 'number';
    year.value = currentYear;
    year.min = 1;
    year.max = 9999;
    const period = elem('select',elem('label',tools,'Период'));
    period.add(new Option('Весь месяц','full'));
    period.add(new Option('С 1 по 15 число','half'));
    const controls = elem('div',card,'','tools');
    const result = elem('div',card,'','result');
    const view = elem('div',card,'','view');
    const hint = elem('p',panel,external ? 'Выберите файл .xls или .xlsx формы 0504421. Период определяется по заголовку. Сначала проверьте исходные итоги.' :
        'Выберите период и сформируйте табель. В верхней строке вводите время, в нижней — код дня.','muted');
    function show(value) {
        sheet = value;
        month.value = sheet.month;
        year.value = sheet.year;
        period.value = sheet.half ? 'half' : 'full';
        controls.hidden = false;
        result.textContent = '';
        drawGrid(view,sheet);
    }
    function settings() {
        return [Number(year.value),Number(month.value),period.value === 'half'];
    }
    function run(action) {
        try {
            action();
        } catch (error) {
            result.textContent = error.message;
        }
    }
    function generate() {
        if (sheet && !confirm('Сформировать заново? Ручные исправления будут потеряны.')) return;
        if (!data.employees.length) throw Error('Сначала добавьте сотрудников.');
        show(generateSheet(data.employees,...settings()));
    }
    if (external) {
        const file = elem('input',elem('label',tools,'Открыть файл Excel','button primary'));
        file.type = 'file';
        file.accept = '.xls,.xlsx';
        file.hidden = true;
        file.onchange = async () => {
            const selected = file.files[0];
            file.value = '';
            if (!selected || (sheet && !confirm('Открыть другой файл и заменить текущие правки?'))) return;
            try {
                const bytes = await selected.arrayBuffer();
                const value = importExcel(bytes,...settings());
                source = bytes;
                show(value);
                hint.textContent = selected.name + ' · ' + value.rows.length + ' стр. сотрудников. Изменение периода перечитает файл.';
            } catch (error) {
                result.textContent = 'Файл не загружен. ' + error.message;
            }
        };
    } else {
        elem('button',tools,'Сформировать по расписанию','primary').onclick = () => run(generate);
    }
    for (const control of [month,year,period]) {
        control.onchange = () => {
            if (!sheet) return;
            const previous = sheet;
            if (external) {
                const params = settings();
                show(previous);
                if (confirm('Перечитать исходный файл для нового периода? Ручные правки будут потеряны.')) {
                    run(() => show(importExcel(source,...params,true)));
                }
            } else {
                if (!confirm('Сменить период и заново заполнить по расписанию? Ручные правки будут потеряны.')) {
                    show(previous);
                    return;
                }
                const params = settings();
                show(previous);
                run(() => show(generateSheet(data.employees,...params)));
            }
        };
    }
    function calculate() {
        const totals = sheet.rows.map(row => calculateEmployeeTotals(row,sheet.half));
        sheet.rows.forEach((row,i) => row.totals = totals[i]);
        drawGrid(view,sheet);
        result.textContent = 'Итоги рассчитаны. ' + titleOf(sheet) + ' · сотрудников — ' + sheet.rows.length;
    }
    function action(text,handler,style) {
        elem('button',controls,text,style).onclick = () => run(handler);
    }
    action('Рассчитать итоги',calculate);
    action('Проверить',() => {
        const errors = checkSheet(sheet);
        if (external) errors.push(...checkExcel(sheet));
        result.textContent = errors.length ? 'Замечаний — ' + errors.length + '\n' + errors.join('\n') : 'Проверка завершена. Ошибок нет.';
        result.scrollTop = 0;
    });
    if (!external) action('Сохранить',() => {
        calculate();
        data.archive.unshift(structuredClone({...sheet,saved:new Date().toISOString()}));
        persist();
        result.textContent = 'Снимок сохранён в базе табелей.';
    },'push');
    action('Скачать Excel',() => {
        calculate();
        downloadSheets([sheet]);
    },external ? 'primary push' : 'primary');
    controls.hidden = true;
    return show;
}

function drawArchive() {
    const body = $('#archive');
    body.replaceChildren();
    if (!data.archive.length) {
        const cell = body.insertRow().insertCell();
        cell.colSpan = 6;
        cell.textContent = 'Пока нет табелей. Сформируйте и сохраните первый в разделе «Табель».';
    }
    data.archive.forEach((sheet,i) => {
        const row = body.insertRow();
        const choice = elem('input',row.insertCell());
        choice.type = 'checkbox';
        choice.setAttribute('aria-label','Выбрать ' + titleOf(sheet));
        row.insertCell().textContent = titleOf(sheet);
        row.insertCell().textContent = sheet.half ? '1–15' : 'Весь месяц';
        row.insertCell().textContent = new Date(sheet.saved).toLocaleString('ru');
        row.insertCell().textContent = sheet.rows.length;
        const buttons = elem('div',row.insertCell(),'','actions');
        elem('button',buttons,'Просмотр').onclick = () => {
            $('#preview h2').textContent = titleOf(sheet);
            drawGrid($('#preview .view'),sheet,true);
            $('#preview').showModal();
        };
        elem('button',buttons,'Открыть').onclick = () => {
            if ($('#department table') && !confirm('Заменить текущий табель выбранным снимком?')) return;
            department(structuredClone(sheet));
            switchTab(1);
        };
        elem('button',buttons,'Скачать').onclick = () => downloadSheets([sheet]);
        elem('button',buttons,'Удалить','danger').onclick = () => {
            if (!confirm('Удалить снимок за ' + titleOf(sheet) + '?')) return;
            data.archive.splice(i,1);
            persist();
            drawArchive();
        };
    });
    $('#multi').onclick = () => downloadSheets(data.archive.filter((sheet,i) => body.rows[i].querySelector('input').checked));
}
