const key = 'timesheet-v1';
let data = {employees: [], archive: []};

// Храним общий снимок, чтобы состав и архив восстанавливались вместе.
function readBackup(text) {
    const value = JSON.parse(text);
    if (!Array.isArray(value.employees) || !Array.isArray(value.archive)) throw Error('Нет состава или базы');
    for (const person of value.employees) {
        validateEmployee(person, 2024);
        if (!Array.isArray(person.schedule) || person.schedule.length !== 7) throw Error('Ошибка графика');
    }
    for (const sheet of value.archive) {
        if (!sheet.saved || !Array.isArray(sheet.rows) || sheet.month < 1 || sheet.month > 12) throw Error('Ошибка табеля');
        for (const row of sheet.rows) {
            if (!Array.isArray(row.days) || row.days.length < 15) throw Error('Ошибка дней');
            row.totals = calculateEmployeeTotals(row, sheet.half);
        }
    }
    return value;
}

function storageWarning() {
    $('#local').textContent = 'Хранение в памяти';
    $('#warning').textContent = 'Браузер не смог прочитать или сохранить данные. До закрытия страницы скачайте JSON в разделе «База табелей».';
}

function persist() {
    try {
        localStorage.setItem(key, JSON.stringify(data));
        $('#local').textContent = 'Локальное хранение';
        $('#warning').textContent = '';
    } catch {
        storageWarning();
    }
}

function loadData() {
    data.employees = demoStaff();
    try {
        const saved = localStorage.getItem(key);
        if (saved) data = readBackup(saved);
        persist();
    } catch {
        storageWarning();
    }
}
