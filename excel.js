// Координаты формы 0504421. В образцах каждый день занимает четыре столбца,
// а между 15 и 16 числом стоит блок итогов шириной в семь столбцов.
const excelMonths = [
    'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'
];

function dayColumn(day) {
    return XLSX.utils.encode_col(34 + (day - 1) * 4 + (day > 15 ? 7 : 0));
}

function excelText(cell) {
    return String(cell?.v ?? '').trim();
}

function excelTime(cell) {
    if (!cell || cell.t === 'z') return '';
    if (cell.t === 'e') return cell.w || 'Ошибка Excel';
    if (cell.t !== 'n') return excelText(cell);
    // В формате ч:мм Excel хранит долю суток. Обычное число 6.3 означает 6,30.
    if (cell.v >= 0 && /h.*m/i.test(cell.z) && XLSX.SSF.is_date(cell.z)) {
        return formatTime(Math.round(cell.v * 1440));
    }
    try {
        return formatTime(parseTime(cell.v));
    } catch (error) {
        // Некорректное значение остаётся видимым для проверки и ручного исправления.
        return excelText(cell);
    }
}

function readPair(page, col, line) {
    return {time: excelTime(page[col + line]), code: excelText(page[col + (line + 1)])};
}

function excelDayCount(page) {
    let count = 0;
    while (count < 31 && Number(page[dayColumn(count + 1) + '11']?.v) === count + 1) count++;
    if (count < 28 || !/итого/i.test(excelText(page.CQ11)) ||
        !/всего/i.test(excelText(page[dayColumn(count + 1) + '11']))) {
        throw new Error('Не найдена форма 0504421. Нужны дни в строке 11 и итоги после 15-го и последнего дня.');
    }
    return count;
}

// Читаем только первый лист. Остальные листы остаются в книге для обратной записи.
// Формулы не исполняем, используем сохранённые значения ячеек.
function importExcel(arrayBuffer, year, month, half, force = false) {
    let book;
    try {
        book = XLSX.read(arrayBuffer, {type: 'array', cellNF: true, cellStyles: true, cellHTML: false});
    } catch (error) {
        throw new Error('Не удалось прочитать книгу Excel. Проверьте формат файла и защиту паролем.');
    }
    const page = book.Sheets[book.SheetNames[0]];
    if (!page?.['!ref']) throw new Error('Первый лист книги пуст.');
    const count = excelDayCount(page);
    if (!force) {
        month = excelMonths.indexOf(excelText(page.BZ4).toLowerCase()) + 1 || month;
        const textYear = excelText(page.CS4) + excelText(page.CW4);
        if (/^\d{4}$/.test(textYear)) year = Number(textYear);
        const period = excelText(page.BD4).match(/по\s*(\d+)/i);
        if (period) half = Number(period[1]) === 15;
    }
    if (daysInMonth(year, month) !== count) {
        throw new Error('В таблице ' + count + ' дн. Выберите месяц с таким же количеством дней.');
    }
    const rows = [];
    const lastLine = XLSX.utils.decode_range(page['!ref']).e.r + 1;
    for (let line = 13; line < lastLine; line += 2) {
        const name = excelText(page['B' + line]);
        const number = excelText(page['N' + line]);
        if (!name && !number) break;
        // В сентябрьском образце есть только учётные номера. ФИО в книгу не дописываем.
        rows.push({
            line,
            name: name || 'Таб. № ' + number,
            position: excelText(page['Z' + line]),
            rate: excelText(page['T' + line]),
            days: Array.from({length: count}, (_, i) => readPair(page, dayColumn(i + 1), line)),
            original: {
                first: readPair(page, 'CQ', line),
                full: readPair(page, dayColumn(count + 1), line)
            }
        });
    }
    if (!rows.length) throw new Error('В строках с 13-й не найдены ФИО или учётные номера сотрудников.');
    return {year, month, half, rows, excel: book};
}

function excelCodes(codes) {
    return Object.entries(codes).map(([code, count]) => code + '-' + count).join(', ');
}

// Порядок кодов, тип тире и пробелы не должны влиять на сравнение итогов.
function sortedCodes(text) {
    return normalizeDayCode(text).replace(/\s/g, '').replace(/[–—]/g, '-').split(/[,;]/).sort().join(',');
}

function checkExcel(sheet) {
    const errors = [];
    for (const row of sheet.rows) {
        if (row.totals) continue;
        let totals;
        try {
            totals = calculateEmployeeTotals(row, sheet.half);
        } catch (error) {
            // Ошибки времени по дням показывает checkSheet, сравнивать сумму пока нельзя.
            continue;
        }
        for (const key of sheet.half ? ['first'] : ['first', 'full']) {
            const period = key === 'first' ? '1–15' : 'весь месяц';
            const label = row.name + ', ' + period + ' — ';
            const original = row.original[key];
            const expected = totals[key];
            let minutes;
            try {
                if (original.time) minutes = parseTime(original.time);
            } catch (error) {
                minutes = null;
            }
            if (minutes !== expected.minutes) {
                errors.push(label + 'время ' + (original.time || 'не указано') +
                    ', ожидается ' + formatTime(expected.minutes) + '.');
            }
            const codes = excelCodes(expected.codes);
            if (sortedCodes(original.code) !== sortedCodes(codes)) {
                errors.push(label + 'коды «' + (original.code || 'нет') +
                    '», ожидается «' + (codes || 'нет') + '».');
            }
        }
    }
    return errors;
}

function setExcelCell(page, address, value) {
    if (value === '') delete page[address];
    else page[address] = {t: typeof value === 'number' ? 'n' : 's', v: value};
}

// Для нового табеля строим сокращённую форму с теми же адресами, что в образцах.
function newExcelPage(sheet, count) {
    const last = 12 + sheet.rows.length * 2;
    const page = {
        '!ref': 'B1:' + XLSX.utils.encode_col(34 + count * 4 + 13) + last,
        '!merges': [],
        '!cols': Array(34 + count * 4 + 14).fill({wch: 2})
    };
    function merge(start, end, value) {
        page['!merges'].push(XLSX.utils.decode_range(start + ':' + end));
        setExcelCell(page, start, value);
    }
    merge('B1', 'AZ2', 'Табель рабочего времени');
    merge('BD4', 'BX4', '');
    merge('BZ4', 'CR4', '');
    merge('CS4', 'CV4', '');
    merge('CW4', 'CZ4', '');
    merge('B10', 'M12', 'ФИО сотрудника');
    merge('N10', 'S12', '№');
    merge('T10', 'Y12', 'Ставка');
    merge('Z10', 'AH12', 'Должность');
    for (let i = 0; i < sheet.rows.length; i++) {
        const row = sheet.rows[i];
        const line = 13 + 2 * i;
        merge('B' + line, 'M' + (line + 1), row.name);
        merge('N' + line, 'S' + (line + 1), i + 1);
        merge('T' + line, 'Y' + (line + 1), row.rate);
        merge('Z' + line, 'AH' + (line + 1), row.position);
    }
    function addColumn(col, width, title) {
        const end = XLSX.utils.encode_col(XLSX.utils.decode_col(col) + width - 1);
        merge(col + '11', end + '12', title);
        for (let line = 13; line <= last; line++) merge(col + line, end + line, '');
    }
    for (let day = 1; day <= count; day++) addColumn(dayColumn(day), 4, day);
    addColumn('CQ', 7, 'Итого 1–15');
    addColumn(dayColumn(count + 1), 7, 'Всего за месяц');
    return page;
}

function writeExcelTotals(page, col, line, totals) {
    setExcelCell(page, col + line, formatTime(totals.minutes));
    setExcelCell(page, col + (line + 1), excelCodes(totals.codes));
}

function fillExcelPage(sheet) {
    const count = daysInMonth(sheet.year, sheet.month);
    const book = sheet.excel;
    // Копируем лист и заменяем только изменённые ячейки, не трогая исходную книгу.
    const page = book ? {...book.Sheets[book.SheetNames[0]]} : newExcelPage(sheet, count);
    const year = String(sheet.year).padStart(4, '0');
    const header = {
        BD4: 'за период с 1 по ' + (sheet.half ? 15 : count),
        BZ4: excelMonths[sheet.month - 1], CS4: year.slice(0, 2), CW4: year.slice(2)
    };
    for (const [address, value] of Object.entries(header)) {
        if (excelText(page[address]) !== value) setExcelCell(page, address, value);
    }
    sheet.rows.forEach((row, i) => {
        const line = row.line || 13 + i * 2;
        row.days.slice(0, sheet.half ? 15 : count).forEach((day, index) => {
            const col = dayColumn(index + 1);
            const before = readPair(page, col, line);
            if (before.time !== day.time) setExcelCell(page, col + line, day.time);
            if (before.code !== day.code) setExcelCell(page, col + (line + 1), day.code);
        });
        const totals = calculateEmployeeTotals(row, sheet.half);
        writeExcelTotals(page, 'CQ', line, totals.first);
        if (totals.full) writeExcelTotals(page, dayColumn(count + 1), line, totals.full);
    });
    return page;
}

function exportExcel(sheets) {
    if (sheets.length === 1 && sheets[0].excel) {
        const book = sheets[0].excel;
        const pages = {...book.Sheets};
        pages[book.SheetNames[0]] = fillExcelPage(sheets[0]);
        return {...book, Sheets: pages};
    }
    const book = XLSX.utils.book_new();
    sheets.forEach((sheet, i) => {
        const title = (i + 1) + '. ' + sheet.month + '.' + sheet.year + (sheet.half ? ' (1–15)' : '');
        XLSX.utils.book_append_sheet(book, fillExcelPage(sheet), title);
    });
    return book;
}
