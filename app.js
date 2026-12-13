const $ = selector => document.querySelector(selector);
function elem(tag,parent,text = '',className = '') {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = className;
    parent.append(node);
    return node;
}

const icons = {
    people:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M17 4q6 3 0 7 M19 15q4 1 3 6',
    calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2 M3 10h18 M8 3v4 M16 3v4 M8 15l3 3 5-5',
    archive:'M3 4h18v5H3z M5 9v11h14V9 M10 13h4',
    file:'M14 2H5v20h14V7l-5-5v6h5 M9 12l6 6 M15 12l-6 6',
    help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4 3l-1 1v1 M12 17v.1',
    info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 11v6 M12 7v.1',
    plus:'M12 5v14 M5 12h14',edit:'M4 16L17 3l4 4L8 20l-5 1z M14 6l4 4',
    search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
    demo:'M3 11a9 9 0 1 1 2 7 M3 5v6h6 M12 7v5l3 2'
};
function addIcon(target,name) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    const path = document.createElementNS(ns,'path');
    path.setAttribute('d',icons[name]);
    svg.append(path);
    target.prepend(svg);
}

let timer;
function notifyUser(text) {
    clearTimeout(timer);
    $('#notice').hidden = false;
    $('#notice').textContent = text;
    timer = setTimeout(() => $('#notice').hidden = true,3200);
}

function switchTab(index) {
    document.querySelectorAll('section').forEach((section,i) => section.hidden = i !== index);
    document.querySelectorAll('nav button').forEach((button,i) => button.classList.toggle('active',i === index));
    $('#notice').hidden = true;
    if (index === 2) drawArchive();
    window.scrollTo(0,0);
}

const tabs = ['Состав подразделения','Табель','База табелей','Обработка Excel','Помощь','О программе'];
tabs.forEach((title,i) => {
    const button = elem('button',$('nav'),title);
    addIcon(button,['people','calendar','archive','file','help','info'][i]);
    button.onclick = () => switchTab(i);
});
addIcon($('#logo'),'calendar');
addIcon($('#demo'),'demo');
addIcon($('#add'),'plus');
addIcon($('.search'),'search');
document.querySelectorAll('.close').forEach(button => button.onclick = () => button.closest('dialog').close());
$('#search').oninput = drawStaff;
$('#status').onchange = drawStaff;
$('#add').onclick = () => editEmployee();
$('#demo').onclick = () => {
    if (!confirm('Заменить текущий состав восемью примерами? Сохранённые табели останутся в базе.')) return;
    data.employees = demoStaff();
    $('#search').value = '';
    $('#status').selectedIndex = 0;
    persist();
    drawStaff();
};
$('#backup').onclick = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
    link.download = 'Табели.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),1000);
};
$('#restore').onchange = async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
        const copy = readBackup(await file.text());
        if (!confirm('Заменить состав и базу данными из копии?')) return;
        data = copy;
        persist();
        drawStaff();
        drawArchive();
    } catch {
        alert('Неверная резервная копия. Выберите JSON, сохранённый в программе.');
    }
};

loadData();
drawStaff();
const department = setupSheet($('#department'),false);
setupSheet($('#external'),true);
switchTab(0);
