const weekdays = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
const standard = ['8,00','8,00','8,00','8,00','7,00','В','В'];
const today = new Date();
const currentYear = today.getFullYear();
const currentMonth = today.getMonth() + 1;
const isoToday = today.toLocaleDateString('sv-SE');

// Сценарии приёма и увольнения привязаны к текущему месяцу.
function demoStaff() {
    const names = ['Алексеева Мария Игоревна','Белов Илья Андреевич','Воронова Анна Олеговна',
        'Громов Денис Павлович','Захарова Елена Викторовна','Крылов Артём Сергеевич',
        'Морозова София Ильинична','Орлов Максим Романович'];
    const jobs = ['Заведующая лабораторией','Ведущий инженер','Лаборант','Инженер','Научный сотрудник',
        'Техник','Лаборант','Инженер'];
    const month = String(currentMonth).padStart(2,'0');
    const leave = ['','', '04.' + month + '-11.' + month,'','15.' + month + '-22.' + month,'','',''];
    return names.map((name,i) => ({
        id: i + 1, name, position: jobs[i], rate: i === 2 ? '0,5' : '1',
        start: i === 6 ? currentYear + '-' + month + '-14' : '2022-01-01',
        end: i === 7 ? currentYear + '-' + month + '-12' : '',
        vacations: leave[i],
        schedule: [
            standard, ['В','8,00','8,00','8,00','8,00','7,00','В'],
            ['4,00','4,00','4,00','4,00','3,30','В','В'],
            ['7,15','7,30','7,45','8,00','7,00','В','В']
        ][i] || standard
    }));
}

function drawStaff() {
    const body = $('#people');
    body.replaceChildren();
    const search = $('#search').value.toLowerCase().trim();
    const filter = $('#status');
    $('#count').textContent = data.employees.length;
    data.employees.forEach((person,i) => {
        const status = person.end && person.end < isoToday ? 2 : person.start > isoToday ? 3 : 1;
        if (filter.selectedIndex && status !== filter.selectedIndex) return;
        if (!(person.name + ' ' + person.position).toLowerCase().includes(search)) return;
        const row = body.insertRow();
        const identity = elem('div',row.insertCell(),'','identity');
        const initials = person.name.split(/\s+/).slice(0,2).map(word => word[0]).join('');
        elem('b',identity,initials.toUpperCase(),'avatar tone' + i%5);
        elem('span',identity,person.name);
        row.insertCell().textContent = person.position;
        row.insertCell().textContent = person.rate;
        const week = elem('div',row.insertCell(),'','chips');
        person.schedule.forEach((value,index) => {
            const off = normalizeDayCode(value) === 'В';
            elem('span',week,weekdays[index],off ? 'off' : '').title = value;
        });
        row.insertCell().textContent = person.vacations.replaceAll('-', '–') || '—';
        elem('span',row.insertCell(),filter.options[status].text,'status s' + status);
        const edit = elem('button',row.insertCell(),'','icon');
        edit.title = 'Изменить — ' + person.name;
        addIcon(edit,'edit');
        edit.onclick = () => editEmployee(person);
    });
    $('#found').textContent = 'Показано ' + body.rows.length + ' из ' + data.employees.length;
    if (!body.rows.length) body.insertRow().insertCell().colSpan = 7;
    if (!body.textContent) body.rows[0].cells[0].textContent = 'Сотрудники не найдены';
}

function editEmployee(person) {
    const form = $('#employee');
    form.oninput = () => $('#error').textContent = '';
    $('#error').textContent = '';
    $('#editor h2').textContent = person ? 'Редактирование сотрудника' : 'Добавление сотрудника';
    const initial = person || {rate:'1',start:isoToday,schedule:standard};
    for (const input of form.querySelectorAll('input[name]')) input.value = initial[input.name] || '';
    $('#week').replaceChildren();
    const inputs = weekdays.map((day,i) => {
        const input = elem('input',elem('label',$('#week'),day));
        input.required = true;
        input.value = initial.schedule[i];
        return input;
    });
    form.onsubmit = event => {
        event.preventDefault();
        const entry = Object.fromEntries(new FormData(form));
        for (const field in entry) entry[field] = entry[field].trim();
        entry.schedule = inputs.map(input => input.value.trim().toUpperCase());
        try {
            validateEmployee(entry, Number($('#department .year').value));
            if (person) Object.assign(person,entry);
            else data.employees.push({...entry,id:Date.now()});
            persist();
            $('#editor').close();
            $('#search').value = '';
            $('#status').selectedIndex = 0;
            drawStaff();
            notifyUser('Состав обновлён. Для нового графика сформируйте табель заново.');
        } catch (error) {
            $('#error').textContent = error.message;
        }
    };
    $('#editor').showModal();
}
