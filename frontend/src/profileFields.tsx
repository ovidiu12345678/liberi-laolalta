import { useEffect, useState } from 'react';

export const months = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
export const countries = ['România', 'Republica Moldova', 'Italia', 'Spania', 'Germania', 'Franța', 'Regatul Unit', 'Irlanda', 'Austria', 'Belgia',
  'Olanda', 'Danemarca', 'Suedia', 'Norvegia', 'Elveția', 'Portugalia', 'Grecia', 'Ungaria', 'Bulgaria', 'Statele Unite', 'Canada'];

const pad = (value: number) => String(value).padStart(2, '0');

/** Data nașterii ca trei liste (zi, lună, an) — ușor de ales și pe telefon. Valoarea e „AAAA-LL-ZZ” sau „”. */
export function BirthDateInput({id, value, onChange, required = false}: {id: string; value: string; onChange: (value: string) => void; required?: boolean}) {
  const [parts, setParts] = useState(() => value ? value.split('-').map(Number) : [0, 0, 0]);
  useEffect(() => { setParts(value ? value.split('-').map(Number) : [0, 0, 0]); }, [value]);
  const [year, month, day] = parts;
  const thisYear = new Date().getFullYear();
  const daysInMonth = year && month ? new Date(year, month, 0).getDate() : 31;

  function change(index: number, next: number) {
    const updated = [...parts];
    updated[index] = next;
    const limit = updated[0] && updated[1] ? new Date(updated[0], updated[1], 0).getDate() : 31;
    if (updated[2] > limit) updated[2] = limit;
    setParts(updated);
    onChange(updated.every(Boolean) ? `${updated[0]}-${pad(updated[1])}-${pad(updated[2])}` : '');
  }

  return (
    <div className="date-select" role="group" aria-labelledby={id + '-label'}>
      <select id={id} aria-label="Ziua" required={required} value={day || ''} onChange={event => change(2, Number(event.target.value))}>
        <option value="">Ziua</option>
        {Array.from({length: daysInMonth}, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
      </select>
      <select aria-label="Luna" required={required} value={month || ''} onChange={event => change(1, Number(event.target.value))}>
        <option value="">Luna</option>
        {months.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
      </select>
      <select aria-label="Anul" required={required} value={year || ''} onChange={event => change(0, Number(event.target.value))}>
        <option value="">Anul</option>
        {Array.from({length: thisYear - 13 - 1900 + 1}, (_, index) => thisYear - 13 - index).map(item => <option key={item} value={item}>{item}</option>)}
      </select>
    </div>
  );
}

export function CountryOptions() {
  return <datalist id="countries">{countries.map(name => <option key={name} value={name} />)}</datalist>;
}

export function birthLabel(iso: string) {
  const [year, month, day] = iso.split('-').map(Number);
  const today = new Date();
  const age = today.getFullYear() - year - (today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day) ? 1 : 0);
  return `${day} ${months[month - 1]} ${year} · ${age} de ani`;
}
