// В Excel число 7,30 хранится как 7,3. Восстанавливаем ноль справа
// и переводим часы и минуты по отдельности, без дробной арифметики.
function parseTime(value) {
    const text = String(value ?? '').trim().replace(',', '.');
    if (!text) return 0;
    if (!/^\d+(\.\d{1,2})?$/.test(text)) {
        throw new Error('Введите неотрицательное время в формате Ч,ММ.');
    }
    const [hours, fraction = ''] = text.split('.');
    const minutes = Number(fraction.padEnd(2, '0'));
    if (minutes > 59) throw new Error('Минуты должны быть от 00 до 59.');
    const total = Number(hours) * 60 + minutes;
    if (!Number.isSafeInteger(total)) throw new Error('Слишком большое число часов.');
    return total;
}

// Целая часть даёт часы без ограничения в 24 часа, остаток — минуты.
function formatTime(totalMinutes) {
    return Math.floor(totalMinutes / 60) + ',' + String(totalMinutes % 60).padStart(2, '0');
}

// В образцах отпуск отмечен как русской, так и латинской буквой.
function normalizeDayCode(value) {
    return String(value ?? '').trim().toUpperCase().replaceAll('O', 'О');
}

function countDayCodes(values) {
    const codes = {};
    for (const value of values) {
        for (const code of normalizeDayCode(value)) {
            if (code.trim() && code !== 'В') codes[code] = (codes[code] || 0) + 1;
        }
    }
    return codes;
}

function calculatePeriodTotals(days) {
    const codes = countDayCodes(days.map(day => day.code));
    const minutes = days.reduce((sum, day) => sum + parseTime(day.time), 0);
    return {minutes, work: codes.Ф || 0, vacation: codes.О || 0, codes};
}

function calculateEmployeeTotals(row, half) {
    return {
        first: calculatePeriodTotals(row.days.slice(0, 15)),
        full: half ? null : calculatePeriodTotals(row.days)
    };
}

// Нулевой день следующего месяца совпадает с последним днём выбранного.
// setUTCFullYear позволяет задать и годы до 100 без прибавления 1900.
function calendarDate(year, month, day) {
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    return date;
}

function daysInMonth(year, month) {
    if (!Number.isInteger(year) || year < 1 || year > 9999 ||
        !Number.isInteger(month) || month < 1 || month > 12) {
        throw new Error('Проверьте месяц и год.');
    }
    return calendarDate(year, month + 1, 0).getUTCDate();
}

// Преобразование в ISO позволяет сравнивать даты как строки.
function vacationDate(text, year) {
    const [day, month] = text.split('.').map(Number);
    if (day < 1 || month < 1 || month > 12 || day > daysInMonth(year, month)) {
        throw new Error('Несуществующая дата отпуска ' + text + ' для ' + year + ' года.');
    }
    return calendarDate(year, month, day).toISOString().slice(0, 10);
}

function validateVacations(periods) {
    for (const period of periods) {
        if (period.start > period.end) throw new Error('Конец отпуска раньше начала.');
    }
}

function parseVacations(value, year) {
    if (!value?.trim()) return [];
    const periods = value.split(',').map(part => {
        if (!/^\d{2}\.\d{2}-\d{2}\.\d{2}$/.test(part.trim())) {
            throw new Error('Введите отпуск в формате 10.05-23.05. Несколько периодов разделите запятой.');
        }
        const [start, end] = part.trim().split('-');
        return {start: vacationDate(start, year), end: vacationDate(end, year)};
    });
    validateVacations(periods);
    return periods;
}

function isVacationDay(date, periods) {
    return periods.some(period => date >= period.start && date <= period.end);
}

function validateEmployee(employee, year) {
    if (!employee.name?.trim() || !employee.position?.trim()) {
        throw new Error('Заполните ФИО и должность.');
    }
    const rate = String(employee.rate).trim().replace(',', '.');
    if (!/^\d+(\.\d+)?$/.test(rate) || Number(rate) <= 0 || !Number.isFinite(Number(rate))) {
        throw new Error('Ставка должна быть положительным числом.');
    }
    if (!employee.start) throw new Error('Укажите дату приёма.');
    for (const date of [employee.start, employee.end].filter(Boolean)) {
        const [yearPart, month, day] = date.split('-').map(Number);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || day < 1 || day > daysInMonth(yearPart, month)) {
            throw new Error('Проверьте дату приёма или увольнения.');
        }
    }
    if (employee.end && employee.end < employee.start) throw new Error('Увольнение раньше приёма.');
    if (!Array.isArray(employee.schedule) || employee.schedule.length !== 7) {
        throw new Error('Заполните расписание на семь дней.');
    }
    for (const value of employee.schedule) {
        if (normalizeDayCode(value) === 'В') continue;
        const minutes = parseTime(value);
        if (!minutes || minutes > 1440) throw new Error('В расписании укажите время от 0,01 до 24,00 или В.');
    }
    parseVacations(employee.vacations, year);
}

// Собственный массив расписания защищает снимок от правок в карточке.
function generateSheet(employees, year, month, half) {
    const length = daysInMonth(year, month);
    const rows = employees.map(employee => {
        validateEmployee(employee, year);
        const periods = parseVacations(employee.vacations, year);
        const days = Array.from({length}, (_, index) => {
            const date = calendarDate(year, month, index + 1);
            const iso = date.toISOString().slice(0, 10);
            if ((half && index >= 15) || iso < employee.start || (employee.end && iso > employee.end)) {
                return {time: '', code: ''};
            }
            // Отпуск включает выходные. В расписании понедельник имеет индекс 0.
            if (isVacationDay(iso, periods)) return {time: '', code: 'О'};
            const value = employee.schedule[(date.getUTCDay() + 6) % 7];
            if (normalizeDayCode(value) === 'В') return {time: '', code: 'В'};
            return {time: formatTime(parseTime(value)), code: 'Ф'};
        });
        const row = {...employee, schedule: [...employee.schedule], days};
        row.totals = calculateEmployeeTotals(row, half);
        return row;
    });
    return {year, month, half, rows};
}

// Исходные итоги остаются без изменений до отдельного действия «Рассчитать».
function checkSheet(sheet) {
    const errors = [];
    for (const row of sheet.rows) {
        if (row.schedule) {
            try {
                validateEmployee(row, sheet.year);
            } catch (error) {
                errors.push(row.name + ' — ' + error.message);
            }
        }
        let validTimes = true;
        const days = sheet.half ? row.days.slice(0, 15) : row.days;
        days.forEach((day, index) => {
            const label = row.name + ', день ' + (index + 1) + ' — ';
            const code = normalizeDayCode(day.code);
            try {
                const minutes = parseTime(day.time);
                if (minutes > 1440) errors.push(label + 'больше 24 часов за сутки.');
                if (minutes && (!code || code === 'В' || code === 'О')) {
                    errors.push(label + 'указаны часы при коде «' + (code || 'пусто') + '».');
                }
                if (!minutes && code === 'Ф') errors.push(label + 'для Ф укажите время.');
                if (code && !/^\p{L}+$/u.test(code)) errors.push(label + 'код должен состоять из букв.');
            } catch (error) {
                validTimes = false;
                errors.push(label + error.message);
            }
        });
        if (!validTimes || !row.totals) continue;
        const expected = calculateEmployeeTotals(row, sheet.half);
        for (const key of sheet.half ? ['first'] : ['first', 'full']) {
            const old = row.totals[key];
            const current = expected[key];
            const period = key === 'first' ? '1–15' : 'весь месяц';
            const labels = {minutes: 'время', work: 'рабочие дни', vacation: 'отпуск'};
            for (const field of Object.keys(labels)) {
                if (old?.[field] === current[field]) continue;
                const show = value => field === 'minutes' && value != null ? formatTime(value) : (value ?? 'нет');
                errors.push(row.name + ', ' + period + ' — ' + labels[field] + ' ' +
                    show(old?.[field]) + ', ожидается ' + show(current[field]) + '.');
            }
            const allCodes = {...old?.codes, ...current.codes};
            for (const code of Object.keys(allCodes)) {
                if (code === 'Ф' || code === 'О') continue;
                const before = old?.codes?.[code] || 0;
                const after = current.codes[code] || 0;
                if (before !== after) errors.push(row.name + ', ' + period + ' — ' + code +
                    ' ' + before + ', ожидается ' + after + '.');
            }
        }
    }
    return errors;
}
