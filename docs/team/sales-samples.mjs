import {today, warehouses} from './model.mjs';
import {summaryCalculation} from './summary-calculation.mjs';

const materials = ['RSnS белый', 'RSnS микс', 'HCS/HC белый', 'HCS/HC микс'];
const origins = ['Ташкент', 'Ургут', 'Фергана', 'Коканд'];
// USD per truck, in loading-point order. Rounded examples based on the supplied rate sheet.
const truckRates = {
  'Екатеринбург': [2950, 2950, 4100, 4100], 'Новосибирск': [2950, 2950, 4100, 4100],
  'Краснодар': [3800, 3800, 4350, 4350], 'Иваново': [4200, 4200, 4300, 4300], 'Ратмирово': [4000, 4000, 4200, 4200]
};
const companies = [
  ['Поставщик 1', 'Узбекистан', 'Ташкент'], ['Поставщик 2', 'Иран', 'Краснодар'],
  ['Поставщик 3', 'Узбекистан', 'Ургут'], ['Поставщик 4', 'Иран', 'Иваново'],
  ['Поставщик 5', 'Узбекистан', 'Фергана'], ['Поставщик 6', 'Иран', 'Ратмирово'],
  ['Поставщик 7', 'Узбекистан', 'Коканд']
];
function weekDate(end, weeksAgo) {
  return new Date(Date.parse(end) - weeksAgo * 7 * 86400000).toISOString().slice(0, 10);
}
export function salesExamples(end = today(), iranDestination = 'Ратмирово') {
  const state = {suppliers: [], quotes: [], routes: [], rates: []};
  companies.forEach(([name, country, loadingPoint], company) => {
    const point = country === 'Иран' ? iranDestination : loadingPoint;
    materials.forEach((material, grade) => {
      const id = 'sample-' + company + '-' + grade;
      const supplier = {id, name, country, point, material, fiber_group: material.split(' ')[0],
        basis: country === 'Иран' ? 'CPT' : 'FCA', currency: 'USD', weight: 22000, active: true};
      state.suppliers.push(supplier);
      for (let week = 0; week < 12; week++) {
        const date = weekDate(end, 11 - week);
        const trend = [1, -1, 0, 2][(company + grade) % 4];
        const baseCents = [85, 80, 90, 82][grade];
        const supplierOffset = country === 'Иран' ? 16 + company : Math.floor(company / 2);
        const cents = baseCents + supplierOffset + trend * (week - 11) + (country === 'Иран' && point === 'Иваново' ? 2 : 0);
        state.quotes.push({id: id + '-' + week, supplier_id: id, snapshot: supplier,
          quote_date: date, created_at: date, price: cents / 100, vat_rate: 22});
      }
    });
  });
  origins.forEach((point, index) => {
    for (const warehouse of warehouses) {
      const route = {id: point + warehouse, kind: 'FCA', loading_point: point, origin: point, warehouse, active: true};
      state.routes.push(route);
      for (let week = 0; week < 12; week++) {
        const date = weekDate(end, 11 - week);
        state.rates.push({id: route.id + week, route_id: route.id, quote_date: date, created_at: date,
          snapshot: route, usd: truckRates[warehouse][index] - Math.floor((11 - week) / 3) * 50, rub: 0});
      }
    }
  });
  return state;
}
const fmt = new Intl.NumberFormat('ru-RU', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const monthNames = ['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек'];
export function sampleDate(value) {
  const date = new Date(value + 'T00:00:00Z');
  return date.getUTCDate() + ' ' + monthNames[date.getUTCMonth()] + ' ' + date.getUTCFullYear();
}
function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}
function table(headers) {
  const grid = element('table'), head = grid.createTHead().insertRow();
  for (const header of headers) head.append(element('th', header));
  return grid;
}
function addRow(body, cells) {
  const row = body.insertRow();
  for (const value of cells) row.append(element('td', value));
  return row;
}
export function renderSalesExamples(fx) {
  const root = document.querySelector('#sales-examples');
  const end = today();
  const iranDestination = document.querySelector('#sample-iran-destination').value;
  const selectedCountry = document.querySelector('#sample-country').value;
  const state = salesExamples(end, iranDestination);
  const warehouse = document.querySelector('#sample-destination').value;
  const grade = document.querySelector('#sample-material').value;
  const lag = Number(document.querySelector('#sample-period').value);
  const previousDate = weekDate(end, lag);
  const list = document.createDocumentFragment();
  for (const [name, country, point] of companies) {
    if (selectedCountry && country !== selectedCountry) continue;
    const card = element('article');
    card.className = 'sample-company';
    card.append(element('h3', name + ' · ' + country));
    const offers = state.suppliers.filter(s => s.name === name && (!grade || s.material === grade));
    const first = offers[0];
    const dest = first.basis === 'CPT' ? iranDestination : warehouse;
    const delivery = first.basis === 'CPT' ? 'CPT · доставка включена' : 'FCA · ' + point;
    card.append(element('p', delivery + ' → ' + dest + ' · цены в USD/кг'));
    const grid = table(['Волокно', 'Было · ' + sampleDate(previousDate), 'Сейчас · ' + sampleDate(end), 'Изменение', 'С доставкой до ' + dest + ', ₽/кг']);
    const body = grid.createTBody();
    for (const supplier of offers) {
      const calc = summaryCalculation(supplier, state, fx, {asOf: end, warehouse: dest});
      const history = state.quotes.filter(q => q.supplier_id === supplier.id);
      const old = history.find(q => q.quote_date === previousDate);
      const change = (calc.q.price / old.price - 1) * 100;
      const cost = first.basis === 'CPT' ? calc.base : calc.options[0]?.cost;
      const row = addRow(body, [supplier.material, fmt.format(old.price), fmt.format(calc.q.price),
        (change > 0 ? '+' : '') + fmt.format(change) + '%', cost ? fmt.format(cost.net) : 'Нет курса']);
      row.cells[3].className = change > 0 ? 'delta-up' : change < 0 ? 'delta-down' : 'muted';
      if (cost) row.cells[4].append(element('small', fmt.format(cost.gross) + ' с НДС'));
    }
    const scroll = element('div');scroll.className = 'table-scroll';scroll.append(grid);card.append(scroll);
    const details = element('details');details.append(element('summary', 'История за 12 недель'));
    const histories = table(['Неделя', ...offers.map(s => s.material), ...(first.basis === 'FCA' ? ['Фрахт, $/машину'] : [])]);
    const rows = histories.createTBody();
    for (let i = 0; i < 12; i++) {
      const date = weekDate(end, i);
      const cells = offers.map(s => fmt.format(state.quotes.find(q => q.supplier_id === s.id && q.quote_date === date).price));
      if (first.basis === 'FCA') cells.push(state.rates.find(r => r.route_id === point + dest && r.quote_date === date).usd);
      addRow(rows, [sampleDate(date), ...cells]);
    }
    const wrap = element('div');wrap.className = 'table-scroll';wrap.append(histories);details.append(wrap);card.append(details);list.append(card);
  }
  root.querySelector('.sample-list').replaceChildren(list);
  root.querySelector('.sample-fx').textContent = fx ? 'Курс ЦБ РФ на ' + sampleDate(fx.date) + ' · USD ' + fx.rates.USD + ' ₽' : 'Курс ЦБ РФ пока недоступен';
}
